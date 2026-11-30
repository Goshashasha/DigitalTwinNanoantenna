import { afterEach, expect, test, vi } from 'vitest'
import { advance, changedDesign, completion, currentStep, leaveTutorial, TUTORIALS, startTutorial } from '../src/onboarding/tutorials'
import { DEFAULT_DESIGN, DEFAULT_SCENARIO } from '../src/physics/types'
import type { Runner } from '../src/sim/jobs'
import { activeResult, createStore, registerDesign, selectAsset, setMode, simulate, type Store } from '../src/state'
import { loadPrefs, loadRecords } from '../src/storage/records'
import type { Action } from '../src/twin/session'
import { heldRunner } from './runner'
import { memoryStorage } from './storage'

const open = (st = memoryStorage()) => createStore(st, () => 'now')
/** No simulation possible: it ends as failed and the tutorials go on with the estimate. */
const failing: Runner = { start: () => { throw new Error('no worker') } }
afterEach(() => void vi.useRealTimers())
/** A store whose simulations fail at once, and the 400 ms that separate a release from its run. */
function withoutSimulation() {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  const store = createStore(memoryStorage(), () => 'now', failing)
  const settle = () => { simulate(store); vi.advanceTimersByTime(400) }
  return { store, settle }
}
const act = (store: Store, ...actions: Action[]) => actions.forEach((a) => store.dispatch(a))
const tick: Action = { type: 'tick' }
/** Applies at most one step, as the panel does, and returns the step reached. */
function move(store: Store) {
  const next = advance(store.get())
  if (next) store.set({ tutorial: next })
  return store.get().tutorial!.step
}
const reaches = (store: Store, step: number) => { expect(move(store)).toBe(step); expect(advance(store.get()), `nothing more after step ${step}`).toBeNull() }
const waits = (store: Store) => expect(advance(store.get())).toBeNull()
const design = (store: Store, patch: Partial<typeof DEFAULT_DESIGN>) => store.set({ design: { ...store.get().design, ...patch } })

test('the four tutorials', () => {
  expect(TUTORIALS.map((m) => [m.id, m.title, m.mode, m.steps.length])).toEqual([
    ['basics', 'First steps', 'modeling', 6], ['tune', 'Tune the antenna', 'modeling', 10], ['drift', 'The laser drifts', 'experimental', 4], ['ageing', 'The antenna ages', 'experimental', 7]])
  for (const m of TUTORIALS) { expect(m.goal && m.learned).toBeTruthy(); for (const s of m.steps) expect(s.text && s.why && s.target && s.picture).toBeTruthy() }
})

test('tune starts from its own state, and each step completes on its state and not before', () => {
  const { store, settle } = withoutSimulation()
  design(store, { gap: 33 }); store.set({ pinned: { design: DEFAULT_DESIGN, scenario: DEFAULT_SCENARIO }, scenario: { wear: 80, pulses: 9 } })
  setMode(store, 'experimental')
  startTutorial(store, 'tune')
  const s = store.get()
  expect(s.mode).toBe('modeling'); expect(s.design).toEqual({ ...DEFAULT_DESIGN, gap: 20, length: 300 })
  expect(s.scenario.wear).toBe(0); expect(s.view.kind).toBe('shape'); expect(s.pinned).toBeNull(); expect(s.chart.modeling).not.toBe('spectrum')
  waits(store)
  store.set({ view: { ...store.get().view, kind: 'field' } }); reaches(store, 1)
  store.set({ chart: { ...store.get().chart, modeling: 'spectrum' } }); settle(); reaches(store, 2) // detuned at 300 nm
  design(store, { length: 140 }); waits(store) // tuned, but its simulation has not ended
  settle(); expect(store.get().sim.status).toBe('failed'); reaches(store, 3)
  design(store, { gap: 9 }); waits(store)
  design(store, { gap: 8 }); reaches(store, 4)
  store.set({ pinned: { design: store.get().design, scenario: store.get().scenario } }); reaches(store, 5)
  store.set({ scenario: { wear: 59, pulses: 9 } }); waits(store)
  store.set({ scenario: { wear: 60, pulses: 9 } }); reaches(store, 6)
  store.set({ panel: 'numbers' }); reaches(store, 7)
  store.set({ chart: { ...store.get().chart, modeling: 'ageing' } }); reaches(store, 8)
  expect(store.get().tutorial!.finished).toBe(false)
  store.set({ chart: { ...store.get().chart, modeling: 'cep' } }); waits(store) // not done at 10 fs
  store.set({ chart: { ...store.get().chart, modeling: 'ageing' } }); design(store, { duration: 6 }); reaches(store, 9)
  store.set({ chart: { ...store.get().chart, modeling: 'cep' } }); reaches(store, 10)
  expect(store.get().tutorial!.finished).toBe(true)
})

test('advance moves one step at a time', () => {
  const { store, settle } = withoutSimulation(); startTutorial(store, 'tune')
  store.set({ view: { ...store.get().view, kind: 'field' }, chart: { ...store.get().chart, modeling: 'spectrum' } })
  design(store, { length: 140, gap: 8 })
  settle()
  for (const step of [1, 2, 3, 4, 4]) expect(move(store)).toBe(step)
})

test('tune: the estimate does not complete the tuning step while the simulation runs', () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  const { runner, runs } = heldRunner()
  const store = createStore(memoryStorage(), () => 'now', runner)
  startTutorial(store, 'tune')
  store.set({ view: { ...store.get().view, kind: 'field' } }); reaches(store, 1)
  store.set({ chart: { ...store.get().chart, modeling: 'spectrum' } }); reaches(store, 2)
  design(store, { length: 140 })
  const r = activeResult(store.get())
  expect(r.provenance.spectrum).toBe('estimated'); expect(r.spectrum(1177)).toBeGreaterThan(0.95 * r.spectrum(r.resonance))
  waits(store) // idle
  simulate(store); vi.advanceTimersByTime(400)
  expect(runs).toHaveLength(3); expect(store.get().sim.status).toBe('running'); waits(store)
})

test('tune: a gap under the mesh limit completes the tuning step with the estimate', () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  const store = createStore(memoryStorage(), () => 'now', heldRunner().runner)
  startTutorial(store, 'tune')
  store.set({ view: { ...store.get().view, kind: 'field' } }); reaches(store, 1)
  store.set({ chart: { ...store.get().chart, modeling: 'spectrum' } }); reaches(store, 2)
  design(store, { length: 130, gap: 4 }); expect(store.get().sim.status).toBe('unavailable')
  expect(move(store)).toBe(3) // the 4 nm gap then also completes the next step
})

test('drift: ready, running, a drift inside tolerance watched for 2 ticks, then a correction', () => {
  const store = open(); startTutorial(store, 'drift')
  expect(store.get().session.record.id).toBe('TRAINING'); expect(store.get().mode).toBe('experimental')
  waits(store)
  act(store, { type: 'connect' }); waits(store)
  act(store, tick); reaches(store, 1)
  act(store, { type: 'start' }); reaches(store, 2)
  act(store, { type: 'disturb', cep: 2.5 }); waits(store)
  act(store, tick); waits(store)
  act(store, tick); reaches(store, 3)
  act(store, { type: 'disturb', cep: 20 }); waits(store)
  act(store, tick); reaches(store, 4)
  expect(store.get().tutorial!.finished).toBe(true)
})

test('ageing: wear, calibration, Safe Pause, service, restart', () => {
  const store = open(); startTutorial(store, 'ageing')
  act(store, { type: 'connect' }, tick); reaches(store, 1)
  act(store, { type: 'start' }); reaches(store, 2)
  act(store, { type: 'disturb', loss: 22.5 }); reaches(store, 3)
  act(store, { type: 'calibrate' }, tick); reaches(store, 4)
  act(store, { type: 'disturb', loss: 12.5 }); waits(store)
  act(store, tick); expect(store.get().session.status).toBe('safe-pause'); reaches(store, 5)
  act(store, { type: 'service' }); waits(store)
  act(store, tick); reaches(store, 6)
  act(store, { type: 'start' }); reaches(store, 7)
  expect(store.get().tutorial!.finished).toBe(true)
})

test('leaving restores design, scenario and antenna', () => {
  const st = memoryStorage()
  const store = open(st)
  design(store, { gap: 33 }); store.set({ scenario: { wear: 12, pulses: 8 } })
  selectAsset(store, 'ANT-002')
  startTutorial(store, 'tune'); design(store, { gap: 7 })
  startTutorial(store, 'drift'); act(store, { type: 'connect' })
  leaveTutorial(store, true)
  const s = store.get()
  expect(s.tutorial).toBeNull(); expect(s.design.gap).toBe(33); expect(s.scenario).toEqual({ wear: 12, pulses: 8 })
  expect(s.session.record.id).toBe('ANT-002'); expect(s.session.status).toBe('disconnected'); expect(s.pinned).toBeNull()
})

test('leaving without restoring keeps the design and still returns to the previous antenna', () => {
  const store = open(); startTutorial(store, 'tune'); design(store, { gap: 7 }); leaveTutorial(store, false)
  expect(store.get().design.gap).toBe(7)
  startTutorial(store, 'drift'); leaveTutorial(store, false)
  expect(store.get().session.record.id).toBe('ANT-001')
})

test('TRAINING never reaches storage, including after Safe Pause, and is not listed', () => {
  const st = memoryStorage()
  const store = open(st); startTutorial(store, 'ageing')
  act(store, { type: 'connect' }, tick, { type: 'start' }, { type: 'disturb', loss: 90 }, tick)
  expect(store.get().session.status).toBe('safe-pause')
  expect(st.getItem('phz-assets-v2') ?? '').not.toContain('TRAINING')
  expect(Object.keys(store.get().records)).not.toContain('TRAINING')
  leaveTutorial(store, false)
  expect(st.getItem('phz-assets-v2') ?? '').not.toContain('TRAINING')
  expect(loadRecords(st).records['ANT-001']!.safePause).toBe(false)
  expect(registerDesign(store)).toBe('ANT-003')
})

test('the own design stays the saved one during a tutorial', () => {
  const st = memoryStorage()
  const store = open(st); design(store, { gap: 33 }); startTutorial(store, 'tune'); design(store, { gap: 7 })
  expect(loadPrefs(st).design.gap).toBe(33)
})

test('restarting resets progress and the training antenna, and keeps the user design to restore', () => {
  const store = open(); design(store, { gap: 33 })
  startTutorial(store, 'drift'); act(store, { type: 'connect' }, tick); move(store)
  act(store, { type: 'start' }, { type: 'disturb', loss: 20 })
  startTutorial(store, 'drift')
  expect(store.get().tutorial!.step).toBe(0); expect(store.get().session.status).toBe('disconnected')
  expect(store.get().session.record).toMatchObject({ id: 'TRAINING', sensitivity: 100, corrections: 0, events: [] })
  leaveTutorial(store, true)
  expect(store.get().design.gap).toBe(33); expect(store.get().session.record.id).toBe('ANT-001')
})

test('changing mode during the calibration second leaves no session change on the real antenna', () => {
  const st = memoryStorage()
  const store = open(st); startTutorial(store, 'drift'); act(store, { type: 'connect' })
  setMode(store, 'modeling')
  expect(store.get().session.record.id).toBe('ANT-001')
  setMode(store, 'experimental'); act(store, tick, tick)
  expect(store.get().session.status).toBe('disconnected')
  expect(store.get().session.record).toMatchObject({ events: [], history: [] })
})

test('switching mode or antenna by hand leaves the tutorial with a notice, and still offers the design', () => {
  for (const [id, leave] of [['tune', (s: Store) => setMode(s, 'experimental')], ['drift', (s: Store) => selectAsset(s, 'ANT-002')], ['tune', (s: Store) => registerDesign(s)]] as const) {
    const store = open(); startTutorial(store, id); leave(store)
    expect(store.get().tutorial).toMatchObject({ id, finished: true, step: 0 })
    expect(store.get().notice).toContain('Tutorial left')
    waits(store)
  }
  const store = open(); startTutorial(store, 'drift'); selectAsset(store, 'ANT-002')
  expect(store.get().session.record.id).toBe('ANT-002')
})

test('edits made after a tutorial ended are kept on reload and offered back by the next tutorial', () => {
  const st = memoryStorage()
  const store = open(st); design(store, { gap: 33 })
  startTutorial(store, 'tune'); setMode(store, 'experimental') // left by hand
  expect(loadPrefs(st).design.gap).toBe(33) // nothing edited yet: the earlier design is still the saved one
  setMode(store, 'modeling'); design(store, { gap: 44 })
  expect(loadPrefs(st).design.gap).toBe(44)
  expect(open(st).get().design.gap).toBe(44)
  startTutorial(store, 'drift'); leaveTutorial(store, true)
  expect(store.get().design.gap).toBe(44)
})

test('an antenna chosen after a tutorial ended is the one the next tutorial returns to', () => {
  const store = open(); startTutorial(store, 'drift'); selectAsset(store, 'ANT-002')
  startTutorial(store, 'ageing'); leaveTutorial(store, false)
  expect(store.get().session.record.id).toBe('ANT-002')
})

test('first steps: each step completes on its own gesture, and the design is untouched', () => {
  const store = open(); design(store, { gap: 33 }); startTutorial(store, 'basics')
  expect(store.get().panel).toBeNull(); waits(store)
  store.set({ playing: true }); reaches(store, 1)
  store.set({ view: { ...store.get().view, kind: 'field' } }); reaches(store, 2)
  store.set({ selected: { ...store.get().selected, modeling: 'laser' } }); reaches(store, 3)
  store.set({ chart: { ...store.get().chart, modeling: 'spectrum' } }); reaches(store, 4)
  store.set({ panel: 'numbers' }); reaches(store, 5)
  store.set({ panel: 'help' }); reaches(store, 6)
  expect(store.get().tutorial!.finished).toBe(true)
  expect(store.get().design.gap).toBe(33); expect(changedDesign(store.get())).toBe(false)
})

test('the gauge of the tuning step says where the laser is and which way to go', () => {
  const { store, settle } = withoutSimulation(); startTutorial(store, 'tune')
  store.set({ view: { ...store.get().view, kind: 'field' }, chart: { ...store.get().chart, modeling: 'spectrum' } }); move(store); move(store)
  const gauge = () => currentStep(store.get())!.gauge!(store.get())
  settle(); expect(gauge().text).toBe('Laser at 66 % of the best response. Goal: 95 %. Too long: shorten it.')
  expect(gauge().value).toBeLessThan(gauge().goal)
  design(store, { length: 90 }); expect(gauge().text).toContain('Too short: lengthen it.')
  design(store, { length: 140 }); expect(gauge().text).toContain('Release the control')
  settle(); expect(gauge().text).toContain('Tuned.'); expect(gauge().value).toBeGreaterThanOrEqual(gauge().goal)
  reaches(store, 3)
})

test('every gauge is finite at the start of its step', () => {
  const store = open()
  for (const t of TUTORIALS) {
    startTutorial(store, t.id)
    t.steps.forEach((_, step) => {
      store.set({ tutorial: { ...store.get().tutorial!, step } })
      const g = currentStep(store.get())!.gauge?.(store.get())
      if (!g) return
      expect(Number.isFinite(g.value) && g.goal > 0 && g.goal <= 1).toBe(true); expect(g.text).not.toMatch(/NaN|undefined/)
    })
  }
})

test('completion counts finished tutorials and the steps of the one in progress', () => {
  const store = open()
  expect(completion(store.get())).toEqual({ done: 0, total: 4, share: 0 })
  startTutorial(store, 'basics'); store.set({ playing: true }); move(store)
  expect(completion(store.get()).share).toBeCloseTo(1 / 27, 10)
  store.set({ tutorialsDone: ['basics', 'tune', 'drift', 'ageing'] })
  expect(completion(store.get())).toEqual({ done: 4, total: 4, share: 1 })
})
