import { afterEach, expect, test, vi } from 'vitest'
import { DEFAULT_DESIGN, type Design } from '../src/physics/types'
import { activeResult, createStore, onExternalChange, pinnedResult, refine, registerDesign, selectAsset, setMode, simulate, type Store } from '../src/state'
import { loadRecords, saveRecord } from '../src/storage/records'
import { createRecord, type Action } from '../src/twin/session'
import { emptyRun, flush, heldRunner } from './runner'
import { memoryStorage } from './storage'

const open = (st: Storage | null = memoryStorage()) => createStore(st, () => 'now')
const act = (store: Store, ...actions: Action[]) => actions.forEach((a) => store.dispatch(a))
const tick: Action = { type: 'tick' }
function running(st: Storage = memoryStorage()) {
  const store = open(st)
  setMode(store, 'experimental'); act(store, { type: 'connect' }, tick, { type: 'start' })
  return store
}
const pause = (store: Store) => act(store, { type: 'disturb', loss: 35 }, tick)
const stored = (st: Storage, id = 'ANT-001') => loadRecords(st).records[id]!

test('Experimental then Modeling keeps the Modeling design, with a saved antenna of another design', () => {
  const st = memoryStorage()
  saveRecord(st, createRecord('ANT-001', { ...DEFAULT_DESIGN, gap: 30 }))
  const store = open(st)
  store.set({ design: { ...store.get().design, gap: 15 } })
  expect(activeResult(store.get()).effectiveGap).toBe(15)
  setMode(store, 'experimental')
  expect(activeResult(store.get()).effectiveGap).toBe(30)
  setMode(store, 'modeling')
  expect(store.get().design.gap).toBe(15)
  expect(open(st).get().design.gap).toBe(15)
})

test('activeResult is memoized and ignores wear in Experimental', () => {
  const store = open()
  expect(activeResult(store.get())).toBe(activeResult(store.get()))
  store.set({ scenario: { wear: 80, pulses: 9 } })
  expect(activeResult(store.get()).effectiveGap).toBeGreaterThan(10)
  setMode(store, 'experimental')
  expect(activeResult(store.get()).effectiveGap).toBe(10)
})

test('switching antenna stops and saves, and never carries a Safe Pause', () => {
  const st = memoryStorage()
  const store = running(st)
  act(store, tick, tick)
  selectAsset(store, 'ANT-002')
  expect(store.get().session.record.id).toBe('ANT-002'); expect(store.get().session.status).toBe('disconnected')
  expect(stored(st).events[0]!.kind).toBe('stop'); expect(stored(st).totalPulses).toBe(1.56e8)
  selectAsset(store, 'ANT-001'); act(store, { type: 'connect' }, tick, { type: 'start' }); pause(store)
  expect(store.get().session.status).toBe('safe-pause')
  selectAsset(store, 'ANT-002')
  expect(store.get().session.status).toBe('disconnected'); expect(store.get().session.record.safePause).toBe(false)
})

test('Safe Pause survives mode change, antenna change and a new store on the same storage', () => {
  const st = memoryStorage()
  const store = running(st); pause(store)
  setMode(store, 'modeling'); setMode(store, 'experimental')
  expect(store.get().session.status).toBe('safe-pause')
  selectAsset(store, 'ANT-002'); selectAsset(store, 'ANT-001')
  expect(store.get().session.status).toBe('safe-pause')
  const again = open(st); setMode(again, 'experimental')
  expect(again.get().session.status).toBe('safe-pause')
  act(again, { type: 'service' }, tick)
  expect(again.get().session.status).toBe('ready'); expect(stored(st).safePause).toBe(false)
})

test('Safe Pause survives without storage, inside the same page', () => {
  const store = open(null); expect(store.get().storageOk).toBe(false)
  setMode(store, 'experimental'); act(store, { type: 'connect' }, tick, { type: 'start' }); pause(store)
  setMode(store, 'modeling'); selectAsset(store, 'ANT-002'); setMode(store, 'experimental'); selectAsset(store, 'ANT-001')
  expect(store.get().session.status).toBe('safe-pause')
})

test('leaving during calibration: the new session does not become ready by itself', () => {
  const store = open(); setMode(store, 'experimental'); act(store, { type: 'connect' })
  setMode(store, 'modeling'); setMode(store, 'experimental'); act(store, tick, tick)
  expect(store.get().session.status).toBe('disconnected')
  expect(store.get().session.record.history).toHaveLength(0)
})

test('selectAsset is refused while calibrating', () => {
  const store = open(); setMode(store, 'experimental'); act(store, { type: 'connect' })
  selectAsset(store, 'ANT-002')
  expect(store.get().session.record.id).toBe('ANT-001'); expect(store.get().session.status).toBe('calibrating')
})

test('event log, corrections, targets and tolerances come back with the antenna', () => {
  const st = memoryStorage()
  const store = running(st)
  act(store, { type: 'controls', patch: { targetCeo: 120, tolCep: 9 } }, tick)
  const before = store.get().session.record
  expect(before.corrections).toBe(1)
  selectAsset(store, 'ANT-002'); selectAsset(store, 'ANT-001')
  const back = store.get().session.record
  expect(back.controls).toEqual(before.controls); expect(back.corrections).toBe(1)
  expect(back.events.map((e) => e.kind)).toEqual(['stop', ...before.events.map((e) => e.kind)])
})

test('changed targets are in storage right away', () => {
  const st = memoryStorage()
  const store = open(st); setMode(store, 'experimental')
  act(store, { type: 'controls', patch: { targetCep: 45 } })
  expect(stored(st).controls.targetCep).toBe(45)
})

test('running pulses are saved at least every 10 ticks', () => {
  const st = memoryStorage()
  const store = running(st)
  for (let i = 0; i < 10; i++) act(store, tick)
  expect(stored(st).totalPulses).toBe(7.8e8)
})

test('a Safe Pause from another tab wins over a later save', () => {
  const st = memoryStorage()
  const first = running(st)
  const second = running(st); pause(second)
  act(first, { type: 'stop' })
  expect(first.get().session.status).toBe('safe-pause'); expect(stored(st).safePause).toBe(true)
  expect(first.get().notice).toContain('another tab')
})

test('a change of the active antenna in another tab resets the session, other antennas do not', () => {
  const st = memoryStorage()
  const store = running(st); act(store, tick, tick)
  saveRecord(st, { ...createRecord('ANT-002', DEFAULT_DESIGN), corrections: 4 })
  onExternalChange(store, loadRecords(st).records)
  expect(store.get().session.status).toBe('running'); expect(store.get().notice).toBeNull()
  expect(store.get().records['ANT-002']!.corrections).toBe(4)
  saveRecord(st, { ...stored(st), corrections: 7 })
  onExternalChange(store, loadRecords(st).records)
  expect(store.get().session.status).toBe('disconnected'); expect(store.get().session.record.corrections).toBe(7)
  expect(store.get().notice).toBe('This antenna was changed in another tab. Connect again.')
})

test('registerDesign creates ANT-003 with the Modeling design and opens it', () => {
  const st = memoryStorage()
  const store = open(st)
  store.set({ design: { ...store.get().design, gap: 22 } })
  expect(registerDesign(store)).toBe('ANT-003')
  expect(store.get().mode).toBe('experimental'); expect(store.get().session.record.id).toBe('ANT-003')
  expect(stored(st, 'ANT-003').design.gap).toBe(22); expect(store.get().records['ANT-003']).toBeDefined()
})

test('loss is in storage right after disturb', () => {
  const st = memoryStorage()
  const store = running(st); act(store, { type: 'disturb', loss: 12 })
  expect(stored(st).sensitivity).toBe(88)
})

test('preferences are saved as they change', () => {
  const st = memoryStorage()
  open(st).set({ moreOpen: ['modeling-laser'], introSeen: true })
  const again = open(st).get()
  expect(again.moreOpen).toEqual(['modeling-laser']); expect(again.introSeen).toBe(true); expect(again.introOpen).toBe(false)
})

// Simulation: held runs, and timers under the control of the test.
afterEach(() => void vi.useRealTimers())

function simulating(st: Storage = memoryStorage()) {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  const { runner, runs } = heldRunner()
  const store = createStore(st, () => 'now', runner)
  const set = (patch: Partial<Design>) => store.set({ design: { ...store.get().design, ...patch } })
  /** A control let go on a new value. */
  const release = (patch: Partial<Design>) => { set(patch); simulate(store) }
  const wait = (ms = 400) => vi.advanceTimersByTime(ms)
  /** Ends the runs started since `from`, with an enhancement that tells them apart. */
  const finish = async (from = runs.length - 3, enhancement = 15) => {
    for (const r of runs.slice(from)) r.resolve({ ...emptyRun(r.input), gapWave: emptyRun(r.input).incWave.map((v) => v * enhancement) })
    await flush()
  }
  const field = () => activeResult(store.get()).provenance.field
  const done = async () => { simulate(store); wait(); await finish() }
  return { store, runs, set, release, wait, finish, field, done }
}

test('a release starts the three runs after 400 ms, and the result replaces the estimate', async () => {
  const { store, runs, wait, finish, field } = simulating()
  expect(store.get().sim).toMatchObject({ status: 'idle', progress: 0, dx: null, draftEnhancement: null })
  simulate(store); wait(399); expect(runs).toHaveLength(0)
  wait(1); expect(runs).toHaveLength(3); expect(store.get().sim.status).toBe('running'); expect(field()).toBe('estimated')
  runs.forEach((r) => r.progress(0.5)); expect(store.get().sim.progress).toBeCloseTo(0.5, 10)
  await finish()
  expect(store.get().sim).toMatchObject({ status: 'done', progress: 1, dx: 5, draftEnhancement: null })
  expect(field()).toBe('simulated')
  expect(activeResult(store.get()).enhancement).toBeCloseTo(15, 5)
  expect(activeResult(store.get())).toBe(activeResult(store.get()))
})

test('key change returns to the estimate at once', async () => {
  const { store, set, field, done } = simulating()
  await done(); expect(field()).toBe('simulated')
  set({ gap: 12 })
  expect(field()).toBe('estimated'); expect(store.get().sim).toMatchObject({ status: 'idle', dx: null })
})

test('a run cancelled by a new design never changes activeResult', async () => {
  const { store, runs, set, wait, finish, field } = simulating()
  simulate(store); wait()
  set({ gap: 12 })
  expect(runs.every((r) => r.cancelled)).toBe(true); expect(store.get().sim.status).toBe('idle')
  await finish(0)
  expect(field()).toBe('estimated'); expect(store.get().sim.status).toBe('idle')
  set({ gap: 10 }); expect(field()).toBe('estimated') // a cancelled run is not kept either
})

test('coming back to a cached design shows its result with no run', async () => {
  const { store, runs, release, wait, field, done } = simulating()
  await done()
  release({ gap: 12 }); wait(); expect(runs).toHaveLength(6)
  release({ gap: 10 })
  expect(field()).toBe('simulated'); expect(store.get().sim).toMatchObject({ status: 'done', dx: 5 })
  wait(1000); expect(runs).toHaveLength(6)
})

test('ten quick changes start one run', () => {
  const { runs, release, wait } = simulating()
  for (let i = 0; i < 10; i++) { release({ gap: 11 + i }); wait(30) } // a held arrow key
  expect(runs).toHaveLength(0)
  wait(1000)
  expect(runs).toHaveLength(3); expect(runs[0]!.input.gap).toBe(20)
})

test('the 400 ms wait restarts at any new change, also one without a release', () => {
  const { store, runs, set, wait } = simulating()
  simulate(store); wait(300)
  set({ gap: 12 }); wait(399); expect(runs).toHaveLength(0)
  wait(1); expect(runs).toHaveLength(3); expect(runs[0]!.input.gap).toBe(12)
})

test('CEP, energy, polarization, repetition, thickness, pulse count and time never start a run', async () => {
  const { store, runs, release, wait, finish, field, done } = simulating()
  const others = () => {
    release({ cep: 90 }); release({ energy: 90 }); release({ pol: 30 }); release({ rep: 10 }); release({ thickness: 40 })
    store.set({ scenario: { wear: 0, pulses: 12 }, timeFs: 3 }); simulate(store); wait()
  }
  simulate(store); wait()
  others() // during a run: it goes on
  expect(runs).toHaveLength(3); expect(runs.some((r) => r.cancelled)).toBe(false)
  await finish()
  expect(field()).toBe('simulated')
  await done(); others()
  expect(runs).toHaveLength(3); expect(store.get().sim.status).toBe('done')
})

test('tick starts no run, and Experimental simulates the registered design with wear 0', async () => {
  const { store, runs, wait, finish, field } = simulating()
  store.set({ scenario: { wear: 50, pulses: 9 } })
  setMode(store, 'experimental'); wait()
  expect(runs).toHaveLength(3); expect(runs[0]!.input).toMatchObject({ gap: 10, radius: 4 })
  act(store, { type: 'connect' }, tick, { type: 'start' })
  for (let i = 0; i < 20; i++) { act(store, tick); wait(1000) }
  expect(runs).toHaveLength(3); expect(runs.some((r) => r.cancelled)).toBe(false)
  await finish()
  expect(field()).toBe('simulated')
  for (let i = 0; i < 5; i++) { act(store, tick); wait(1000) }
  expect(runs).toHaveLength(3)
})

test('opening an antenna, by mode, selection, registration or another tab, requests its simulation', () => {
  const st = memoryStorage()
  saveRecord(st, createRecord('ANT-002', { ...DEFAULT_DESIGN, gap: 20 }))
  const { store, runs, set, wait } = simulating(st)
  setMode(store, 'experimental'); wait(); expect(runs.at(-1)!.input.gap).toBe(10)
  selectAsset(store, 'ANT-002'); wait(); expect(runs.at(-1)!.input.gap).toBe(20)
  setMode(store, 'modeling'); set({ gap: 30 }); registerDesign(store); wait(); expect(runs.at(-1)!.input.gap).toBe(30)
  saveRecord(st, createRecord('ANT-003', { ...DEFAULT_DESIGN, gap: 40 }))
  onExternalChange(store, loadRecords(st).records); wait()
  expect(runs.at(-1)!.input.gap).toBe(40)
})

test('changing antenna during a run never assigns its result to the new antenna', async () => {
  const st = memoryStorage()
  saveRecord(st, createRecord('ANT-002', { ...DEFAULT_DESIGN, gap: 20 }))
  const { store, runs, wait, finish, field } = simulating(st)
  setMode(store, 'experimental'); wait()
  selectAsset(store, 'ANT-002')
  expect(field()).toBe('estimated'); expect(store.get().sim.status).toBe('idle')
  runs.forEach((r) => r.progress(0.9)); expect(store.get().sim).toMatchObject({ status: 'idle', progress: 0 })
  await finish(0) // it ends before the new request: kept for ANT-001, not shown for ANT-002
  expect(field()).toBe('estimated'); expect(store.get().sim.status).toBe('idle')
  selectAsset(store, 'ANT-001'); expect(field()).toBe('simulated')
  wait(1000); expect(runs).toHaveLength(3)
})

test('a run left by a change of mode goes on, and is shown again on the way back', async () => {
  const { store, runs, set, wait, finish, field } = simulating()
  set({ gap: 15 })
  setMode(store, 'experimental'); wait(); runs.forEach((r) => r.progress(0.9))
  setMode(store, 'modeling'); expect(runs.some((r) => r.cancelled)).toBe(false); expect(store.get().sim.status).toBe('idle')
  setMode(store, 'experimental')
  expect(store.get().sim.status).toBe('running'); expect(store.get().sim.progress).toBeCloseTo(0.9, 10)
  wait(); expect(runs).toHaveLength(3)
  await finish(0); expect(field()).toBe('simulated')
})

test('refine stores draftEnhancement', async () => {
  const { store, runs, release, wait, finish, done } = simulating()
  refine(store); expect(runs).toHaveLength(0) // nothing to refine yet
  await done()
  refine(store)
  expect(runs).toHaveLength(6); expect(runs[3]!.input.dx).toBe(2.5)
  expect(store.get().sim).toMatchObject({ status: 'running', dx: 5 }); expect(store.get().sim.draftEnhancement).toBeCloseTo(15, 5)
  expect(activeResult(store.get()).enhancement).toBeCloseTo(15, 5) // the draft stays on screen
  refine(store); release({ cep: 40 }); wait(); expect(runs).toHaveLength(6)
  await finish(3, 14)
  expect(store.get().sim).toMatchObject({ status: 'done', dx: 2.5 }); expect(store.get().sim.draftEnhancement).toBeCloseTo(15, 5)
  expect(activeResult(store.get()).enhancement).toBeCloseTo(14, 5)
  release({ pol: 60 }) // both are read again with the new setting
  expect(activeResult(store.get()).enhancement).toBeCloseTo(7, 5); expect(store.get().sim.draftEnhancement).toBeCloseTo(7.5, 5)
  refine(store); expect(runs).toHaveLength(6) // already refined
  release({ gap: 12 }); expect(store.get().sim.draftEnhancement).toBeNull()
  release({ gap: 10 }); expect(store.get().sim).toMatchObject({ status: 'done', dx: 2.5 }); expect(store.get().sim.draftEnhancement).toBeCloseTo(7.5, 5)
})

test('a draft already on the finest mesh has nothing to refine', async () => {
  const { store, runs, release, wait, finish } = simulating()
  release({ gap: 5 }); wait(); expect(runs[0]!.input.dx).toBe(2.5)
  await finish()
  refine(store); expect(runs).toHaveLength(3); expect(store.get().sim).toMatchObject({ dx: 2.5, draftEnhancement: null })
})

test('under 5 nm the simulation is unavailable at once, with the reason, and the estimate stays', () => {
  const { store, runs, release, wait, field } = simulating()
  release({ gap: 4 })
  expect(store.get().sim).toMatchObject({ status: 'unavailable', reason: 'The gap is too small for the 2D mesh (under 5 nm).', dx: null })
  wait(1000); expect(runs).toHaveLength(0); expect(field()).toBe('estimated')
  store.set({ scenario: { wear: 50, pulses: 9 } }) // wear widens the effective gap to 5.3 nm
  expect(store.get().sim.status).toBe('idle')
  simulate(store); wait(); expect(runs[0]!.input.dx).toBeCloseTo(2.65, 10)
})

test('a failed run keeps what is shown and the reason, and the next release tries again', async () => {
  const { store, runs, wait, field, done } = simulating()
  simulate(store); wait(); runs[0]!.reject(new Error('out of memory')); await flush()
  expect(store.get().sim.status).toBe('failed'); expect(store.get().sim.reason).toContain('out of memory'); expect(field()).toBe('estimated')
  store.set({ design: { ...store.get().design, cep: 30 } }); expect(store.get().sim.status).toBe('failed')
  await done(); expect(field()).toBe('simulated'); expect(store.get().sim.reason).toBeUndefined()
  refine(store); runs.at(-1)!.reject(new Error('out of memory')); await flush()
  expect(store.get().sim).toMatchObject({ status: 'done', dx: 5, draftEnhancement: null }); expect(store.get().sim.reason).toContain('out of memory')
  expect(field()).toBe('simulated')
  const before = runs.length; refine(store); expect(runs.length).toBe(before + 3) // Refine can be tried again
})

test('the pinned design is simulated when its result is kept, estimated otherwise', async () => {
  const { store, release, done } = simulating()
  store.set({ pinned: { design: store.get().design, scenario: store.get().scenario } })
  expect(pinnedResult(store.get())!.provenance.field).toBe('estimated')
  await done()
  expect(pinnedResult(store.get())!.provenance.field).toBe('simulated')
  release({ gap: 12 })
  expect(pinnedResult(store.get())!.provenance.field).toBe('simulated'); expect(activeResult(store.get()).provenance.field).toBe('estimated')
})

test('without a runner everything stays estimated', () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  const store = open()
  simulate(store); vi.advanceTimersByTime(1000); refine(store)
  expect(store.get().sim.status).toBe('idle'); expect(activeResult(store.get()).provenance.field).toBe('estimated')
})

test('a design pinned while its run is in progress: the run is kept, and the next design waits for it', async () => {
  const { store, runs, wait, release, field } = simulating()
  simulate(store); wait()
  store.set({ pinned: { design: store.get().design, scenario: store.get().scenario } })
  release({ gap: 12 }); wait()
  expect(runs).toHaveLength(3); expect(runs.some((r) => r.cancelled)).toBe(false)
  runs.forEach((r) => r.resolve()); await flush(); wait()
  expect(pinnedResult(store.get())!.provenance.field).toBe('simulated')
  expect(runs).toHaveLength(6); expect(runs[3]!.input.gap).toBe(12)
  runs.slice(3).forEach((r) => r.resolve()); await flush()
  expect(field()).toBe('simulated')
})

test('a reference that only has an estimate is simulated once the design on screen is settled', async () => {
  const { store, runs, done, release } = simulating()
  store.set({ pinned: { design: { ...store.get().design, gap: 15 }, scenario: store.get().scenario } })
  release({ gap: 12 }); await done()
  expect(runs.at(-1)!.input.gap).toBe(15)
  runs.slice(-3).forEach((r) => r.resolve()); await flush()
  expect(pinnedResult(store.get())!.provenance.field).toBe('simulated'); expect(activeResult(store.get()).provenance.field).toBe('simulated')
})
