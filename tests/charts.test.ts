import { expect, test } from 'vitest'
import { spec as ageing } from '../src/charts/ageing'
import { spec as cep } from '../src/charts/cep'
import { dialText } from '../src/charts/dial'
import { spec as history, timeline } from '../src/charts/history'
import { spec as live } from '../src/charts/live'
import { format, niceTicks, readout, type PlotSpec } from '../src/charts/plot'
import { spec as pulse } from '../src/charts/pulse'
import { spec as spectrum } from '../src/charts/spectrum'
import { DEFAULT_DESIGN, RANGES, type Design } from '../src/physics/types'
import { createStore, setMode, type AppState, type Store } from '../src/state'
import type { Action } from '../src/twin/session'
import { keyNumbers } from '../src/ui/shell'
import { memoryStorage } from './storage'

const open = () => createStore(memoryStorage(), () => 'now')
const act = (store: Store, ...actions: Action[]) => actions.forEach((a) => store.dispatch(a))
const tick: Action = { type: 'tick' }
const modeling = (s: AppState): PlotSpec[] => [...pulse(s), cep(s), spectrum(s), ageing(s)]
const experimental = (s: AppState): PlotSpec[] => [live(s), history(s)]

function valid(p: PlotSpec, label: string) {
  for (const axis of [p.x, p.y]) {
    expect(Number.isFinite(axis.min) && Number.isFinite(axis.max), `${label} ${p.title} ${axis.label}`).toBe(true)
    expect(axis.max, `${label} ${p.title} ${axis.label}`).toBeGreaterThan(axis.min)
  }
  const numbers = [...p.series.flatMap((s) => s.points.flat()), ...(p.markers ?? []).flatMap((m) => [m.x, m.y]),
    ...(p.bands ?? []).flatMap((b) => [b.from, b.to]), ...(p.hLines ?? []).map((l) => l.y), p.cursorX ?? 0]
  expect(numbers.every(Number.isFinite), `${label} ${p.title}`).toBe(true)
}

test('every spec has finite points and min < max at the RANGES corners, with pol 90 and sensitivity 0', () => {
  const store = open()
  const keys = ['gap', 'length', 'radius', 'lambda', 'duration', 'energy', 'pol', 'wear'] as const
  for (let mask = 0; mask < 2 ** keys.length; mask++) {
    const corner = Object.fromEntries(keys.map((k, i) => [k, mask & (1 << i) ? RANGES[k].max : RANGES[k].min])) as Record<(typeof keys)[number], number>
    const { wear, ...d } = corner
    const design: Design = { ...DEFAULT_DESIGN, ...d }
    store.set({ design, scenario: { wear, pulses: 14 }, pinned: { design: DEFAULT_DESIGN, scenario: { wear: 0, pulses: 0 } } })
    modeling(store.get()).forEach((p) => valid(p, `corner ${mask}`))
  }
  setMode(store, 'experimental'); experimental(store.get()).forEach((p) => valid(p, 'disconnected'))
  act(store, { type: 'connect' }, tick, { type: 'disturb', loss: 100 })
  experimental(store.get()).forEach((p) => valid(p, 'sensitivity 0'))
  act(store, { type: 'start' })
  experimental(store.get()).forEach((p) => valid(p, 'paused'))
  expect(dialText(store.get())).not.toMatch(/NaN/)
})

test('pulse: incident and local waveform above, forward and reverse emission below, cursor at the time slice', () => {
  const store = open(); store.set({ timeFs: 3.3 })
  const [wave, emission] = pulse(store.get())
  expect(wave.series.map((s) => s.name)).toEqual(['Incident', 'Local'])
  expect(emission.series.map((s) => s.name)).toEqual(['Forward', 'Reverse'])
  expect(wave.x).toEqual(emission.x); expect([wave.cursorX, emission.cursorX]).toEqual([3.3, 3.3])
  expect(emission.series[0]!.points.every(([, y]) => y >= 0)).toBe(true)
  expect(emission.series[1]!.points.every(([, y]) => y <= 0)).toBe(true)
  expect(emission.y.max).toBeGreaterThanOrEqual(Math.max(...emission.series[0]!.points.map(([, y]) => y)))
})

test('cep: marker at the selected phase', () => {
  const store = open(); store.set({ design: { ...DEFAULT_DESIGN, cep: 60 } })
  const p = cep(store.get())
  expect(p.markers).toHaveLength(1); expect(p.markers![0]!.x).toBe(60)
  expect(p.markers![0]!.y).toBeCloseTo(p.series[0]!.points.find(([x]) => x === 60)![1], 10)
})

test('spectrum: band centred on the laser wavelength, width = 0.441*lambda²/(c*duration)', () => {
  const store = open(); store.set({ design: { ...DEFAULT_DESIGN, lambda: 1000, duration: 5 } })
  const [band] = spectrum(store.get()).bands!
  expect((band!.from + band!.to) / 2).toBeCloseTo(1000, 10)
  expect(band!.to - band!.from).toBeCloseTo((0.441 * 1000 ** 2) / (299.792458 * 5), 8)
})

test('ageing: wear 0 → 100, wear 100 → 35, selected point', () => {
  const store = open(); store.set({ scenario: { wear: 40, pulses: 9 } })
  const p = ageing(store.get())
  expect(p.series[0]!.points[0]).toEqual([0, 100])
  const last = p.series[0]!.points.at(-1)!
  expect(last[0]).toBe(100); expect(last[1]).toBeCloseTo(35, 10)
  expect(p.markers![0]).toMatchObject({ x: 40, y: 74 })
})

test('live: predicted dashed, measured solid, fillBetween set; in safe-pause no measured points and a message', () => {
  const store = open(); setMode(store, 'experimental'); act(store, { type: 'connect' }, tick)
  const ready = live(store.get())
  const [predicted, measured] = ready.series
  expect(predicted).toMatchObject({ name: 'Predicted', dash: true }); expect(measured!.dash).toBeFalsy()
  expect(measured!.points).toHaveLength(predicted!.points.length)
  expect(ready.fillBetween).toEqual([0, 1]); expect(ready.message).toBeUndefined(); expect(ready.badge).toBe('mock-measured')
  act(store, { type: 'disturb', loss: 50 }, { type: 'start' })
  const paused = live(store.get())
  expect(paused.series[1]!.points).toEqual([]); expect(paused.message).toContain('Safe Pause')
})

test('history: one point per calibration and service, hLines at 100-warn and 100-critical', () => {
  const store = open(); setMode(store, 'experimental')
  expect(history(store.get()).message).toBeTruthy()
  act(store, { type: 'controls', patch: { warn: 10, critical: 40 } }, { type: 'connect' }, tick, { type: 'disturb', loss: 60 }, { type: 'start' }, { type: 'service' }, tick)
  const p = history(store.get())
  expect(p.series[0]!.points.map(([, y]) => y)).toEqual([100, 100, 100])
  expect(p.hLines!.map((l) => l.y)).toEqual([90, 60])
  expect(store.get().session.record.history).toHaveLength(p.series[0]!.points.length)
  const kinds = timeline(store.get()).map((e) => e.kind)
  expect(kinds).toEqual(['calibration', 'safe-pause', 'safe-pause', 'service', 'calibration'])
})

test('pinning adds one faint series per chart; clearing removes it', () => {
  const store = open()
  const faint = () => modeling(store.get()).map((p) => p.series.filter((s) => s.faint).length)
  expect(faint()).toEqual([0, 0, 0, 0, 0])
  store.set({ pinned: { design: store.get().design, scenario: store.get().scenario } })
  expect(faint()).toEqual([1, 1, 1, 1, 1])
  store.set({ pinned: null })
  expect(faint()).toEqual([0, 0, 0, 0, 0])
})

test('key numbers show the signed difference with the pinned design', () => {
  const store = open()
  expect(keyNumbers(store.get()).every((n) => n.delta === undefined)).toBe(true)
  store.set({ pinned: { design: store.get().design, scenario: store.get().scenario } })
  store.set({ design: { ...store.get().design, gap: 8 } })
  const numbers = Object.fromEntries(keyNumbers(store.get()).map((n) => [n.label, n.delta]))
  expect(numbers['Effective gap']).toBe('-2.0 nm')
  expect(numbers['Field enhancement']).toMatch(/^\+\d+\.\d\d×$/)
  expect(numbers['Pulse exposure']).toBe('+0.0 decades')
})

test('readout interpolates each series that covers x', () => {
  const p: PlotSpec = {
    title: 't', x: { label: 'x', unit: '', min: 0, max: 10 }, y: { label: 'y', unit: '', min: 0, max: 10 }, badge: 'estimated',
    series: [{ name: 'a', color: 'red', points: [[0, 0], [10, 10]] }, { name: 'b', color: 'red', points: [[0, 2], [4, 2]] }, { name: 'c', color: 'red', points: [] }],
  }
  expect(readout(p, 2.5)).toEqual([{ name: 'a', value: 2.5 }, { name: 'b', value: 2 }])
  expect(readout(p, 8)).toEqual([{ name: 'a', value: 8 }])
})

test('rounding noise reads as zero, small real values keep their digits', () => {
  expect(format(Math.cos(Math.PI / 2) * 0.857)).toBe('0')
  expect(format(0.0000042)).toBe('4.2e-6'); expect(format(0.857404)).toBe('0.857')
})

test('niceTicks', () => {
  expect(niceTicks(0, 1.2, 4)).toEqual([0, 0.5, 1])
  for (const [min, max, n] of [[0, 0, 4], [5, 5, 4], [-0.001, 0.001, 5], [700, 1800, 6], [-180, 180, 4], [0, 1e-9, 3], [-15, 15, 6]] as const) {
    const ticks = niceTicks(min, max, n)
    expect(ticks.length).toBeGreaterThan(0)
    expect(new Set(ticks).size).toBe(ticks.length)
    expect(ticks.every(Number.isFinite)).toBe(true)
  }
})
