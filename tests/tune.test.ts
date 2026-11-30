// The interface with real simulated results: the tuning step of tutorial 1, and what an estimate must not meet.
import { afterEach, expect, test, vi } from 'vitest'
import { spec as ageing } from '../src/charts/ageing'
import { spec as cep } from '../src/charts/cep'
import { spec as pulse } from '../src/charts/pulse'
import { spec as spectrum } from '../src/charts/spectrum'
import { advance, startTutorial } from '../src/onboarding/tutorials'
import { computeProxy } from '../src/physics/proxy'
import type { Design } from '../src/physics/types'
import { sceneSummary, simPanel } from '../src/scene/antenna'
import { activeResult, createStore, pinnedResult, refine, simulate, type Store } from '../src/state'
import { PROVENANCE } from '../src/ui/dom'
import { explain } from '../src/ui/explain'
import { keyNumbers } from '../src/ui/shell'
import { flush, solverRunner } from './runner'
import { memoryStorage } from './storage'

const slow = { timeout: 60000 }
const SIMULATED = 'Simulated (2D)'
const INCOMPARABLE = 'vs reference: not comparable, estimated and simulated'
afterEach(() => void vi.useRealTimers())

function simulating() {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  const store = createStore(memoryStorage(), () => 'now', solverRunner)
  const set = (patch: Partial<Design>) => store.set({ design: { ...store.get().design, ...patch } })
  /** Lets the wait and the runs end. */
  const settle = async () => { simulate(store); vi.advanceTimersByTime(400); for (let i = 0; i < 4; i++) await flush() }
  return { store, set, settle }
}
const move = (store: Store) => { const next = advance(store.get()); if (next) store.set({ tutorial: next }); return store.get().tutorial!.step }
const share = (store: Store) => { const r = activeResult(store.get()); return r.spectrum(store.get().design.lambda) / r.spectrum(r.resonance) }
const said = (store: Store) => explain(store.get()).map((e) => e.text).join(' ')

test('tune: not completed at length 300, completed at length 140, gap 20, with a real simulation', slow, async () => {
  const { store, set, settle } = simulating()
  startTutorial(store, 'tune')
  store.set({ view: { ...store.get().view, kind: 'field' } }); expect(move(store)).toBe(1)
  store.set({ chart: { ...store.get().chart, modeling: 'spectrum' } }); expect(move(store)).toBe(2)
  await settle()
  expect(activeResult(store.get()).provenance.spectrum).toBe('simulated')
  console.log(`length 300: laser at ${(100 * share(store)).toFixed(1)} % of the best response`)
  expect(Math.abs(share(store) - 0.66)).toBeLessThan(0.02)
  expect(move(store)).toBe(2)
  expect(said(store)).toContain(`The laser is at ${Math.floor(100 * share(store))} % of this antenna's best response, which is at or beyond 1800 nm.`)
  expect(said(store)).not.toContain('tuned')
  set({ length: 140 }); await settle()
  const best = activeResult(store.get()).resonance
  console.log(`length 140: laser at ${(100 * share(store)).toFixed(1)} % of the best response, at ${best} nm`)
  expect(Math.abs(share(store) - 0.999)).toBeLessThan(0.002)
  expect(said(store)).toContain(`The laser is at 99 % of this antenna's best response, which is at ${best} nm. The antenna is tuned.`)
  expect(move(store)).toBe(3)
})

test('badge and text of a simulated result', slow, async () => {
  const { store, settle } = simulating()
  expect(PROVENANCE.simulated).toBe(SIMULATED)
  expect(simPanel(store.get())).toMatchObject({ provenance: 'estimated', progress: null, reason: null, refine: 'none', refined: null })
  await settle()
  expect(simPanel(store.get())).toMatchObject({ provenance: 'simulated', progress: null, reason: null, refine: 'ready', refined: null })
  expect(sceneSummary({ ...store.get(), view: { ...store.get().view, kind: 'field' } })).toContain('simulated (2D)')
  const badges = Object.fromEntries(keyNumbers(store.get()).map((n) => [n.label, n.badge]))
  expect(badges).toEqual({ 'Field enhancement': 'simulated', 'Laser tuning': 'simulated', 'Peak local field': 'simulated', 'CEP-sensitive current': 'estimated', 'Share of total': 'estimated' })
  const [wave, emission] = pulse(store.get())
  expect([wave.badge, emission.badge, cep(store.get()).badge, spectrum(store.get()).badge]).toEqual(['simulated', 'estimated', 'estimated', 'simulated'])
})

test('refine: progress with the draft on screen, then both values and their difference', slow, async () => {
  const { store, settle } = simulating()
  await settle()
  const draft = activeResult(store.get()).enhancement
  refine(store)
  expect(simPanel(store.get())).toMatchObject({ provenance: 'simulated', progress: 0, refine: 'busy', refined: null })
  for (let i = 0; i < 4; i++) await flush()
  const refined = activeResult(store.get()).enhancement
  const percent = (100 * Math.abs(refined - draft)) / draft
  console.log(`refine at the default design: ${refined.toFixed(3)} against ${draft.toFixed(3)}, ${percent.toFixed(2)} %`)
  expect(simPanel(store.get())).toMatchObject({
    refine: 'none', progress: null, refined: `Refined: ${refined.toFixed(2)}× (draft ${draft.toFixed(2)}×, ${percent.toFixed(1)} % difference)`,
  })
})

test('with a simulation active, the Ageing marker and the reference marker lie on estimated curves', slow, async () => {
  const { store, settle } = simulating()
  await settle()
  store.set({ pinned: { design: store.get().design, scenario: store.get().scenario }, scenario: { wear: 20, pulses: 9 } })
  await settle()
  expect(activeResult(store.get()).provenance.field).toBe('simulated')
  const p = ageing(store.get())
  expect(p.badge).toBe('estimated')
  const [curve, reference] = p.series
  const on = (points: [number, number][], x: number) => points.find(([wear]) => wear === x)![1]
  const [pinnedMarker, marker] = p.markers!
  expect(marker!.y).toBeCloseTo(on(curve!.points, 20), 12)
  expect(marker!.y).toBeCloseTo(computeProxy(store.get().design, { wear: 20, pulses: 9 }).emissionSummary.cepAmplitude, 12)
  expect(pinnedMarker!.y).toBeCloseTo(on(reference!.points, 0), 12)
})

test('"wear raises the phase signal" compares two estimates, also beside a simulation', slow, async () => {
  const { store, settle } = simulating()
  store.set({ design: { ...store.get().design, gap: 6 }, scenario: { wear: 20, pulses: 9 } }); await settle()
  expect(activeResult(store.get()).provenance.field).toBe('simulated')
  expect(said(store)).toContain('At this setting wear raises the phase signal.')
})

test('a simulated design compared with an estimated reference shows no difference value, and names the reference', slow, async () => {
  const { store, set, settle } = simulating()
  store.set({ pinned: { design: { ...store.get().design, gap: 4 }, scenario: store.get().scenario } })
  await settle()
  expect(activeResult(store.get()).provenance.field).toBe('simulated'); expect(pinnedResult(store.get())!.provenance.field).toBe('estimated')
  for (const n of keyNumbers(store.get())) { expect(n.delta, n.label).toBeUndefined(); expect(n.note, n.label).toBe(INCOMPARABLE) }
  const names = () => {
    const s = store.get()
    return [...pulse(s), cep(s), spectrum(s)].map((p) => p.series.filter((x) => x.faint).map((x) => x.name).join())
  }
  expect(names()).toEqual(['Reference local, estimated', 'Reference, estimated field', 'Reference, estimated field', 'Reference, estimated'])
  // both simulated: comparable again
  store.set({ pinned: { design: store.get().design, scenario: store.get().scenario } }); set({ gap: 12 }); await settle()
  for (const n of keyNumbers(store.get())) expect(n.note, n.label).toBeUndefined()
  expect(keyNumbers(store.get())[0]!.delta).toMatch(/^-\d+\.\d\d×$/)
  expect(names()).toEqual(['Reference local', 'Reference', 'Reference', 'Reference'])
  // the reverse: the design on screen estimated, the reference simulated
  set({ gap: 4 })
  expect(keyNumbers(store.get())[0]!.note).toBe(INCOMPARABLE)
  expect(names()).toEqual(['Reference local, simulated', 'Reference, simulated field', 'Reference, simulated field', 'Reference, simulated'])
})
