import { expect, test } from 'vitest'
import { spec as ageing } from '../src/charts/ageing'
import { literature, spec as cep } from '../src/charts/cep'
import { dialText } from '../src/charts/dial'
import { spec as history, timeline } from '../src/charts/history'
import { spec as live } from '../src/charts/live'
import { axisTicks, format, niceTicks, readout, valueTicks, type PlotSpec } from '../src/charts/plot'
import { spec as pulse } from '../src/charts/pulse'
import { spec as spectrum } from '../src/charts/spectrum'
import { computeProxy } from '../src/physics/proxy'
import { DEFAULT_DESIGN, RANGES, type Design } from '../src/physics/types'
import { createStore, registerDesign, setMode, type AppState, type Store } from '../src/state'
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

test('every spec stays finite at the RANGES corners with the new units, with pol 90 and sensitivity 0', () => {
  const store = open()
  const keys = ['gap', 'length', 'radius', 'lambda', 'duration', 'energy', 'pol', 'wear'] as const
  for (let mask = 0; mask < 2 ** keys.length; mask++) {
    const corner = Object.fromEntries(keys.map((k, i) => [k, mask & (1 << i) ? RANGES[k].max : RANGES[k].min])) as Record<(typeof keys)[number], number>
    const { wear, ...d } = corner
    // thickness only scales the currents: both extremes, alternating, instead of twice as many corners
    const odd = [...mask.toString(2)].filter((bit) => bit === '1').length % 2
    const design: Design = { ...DEFAULT_DESIGN, ...d, thickness: odd ? RANGES.thickness.max : RANGES.thickness.min }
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
  expect(wave.series.map((s) => s.name)).toEqual(['Incident (light alone)', 'Local (in the gap)'])
  expect(emission.series.map((s) => s.name)).toEqual(['Forward', 'Reverse direction'])
  expect([wave.y.unit, emission.y.unit]).toEqual(['V/nm', 'µA'])
  expect(emission.y.format!(2.5e-30)).toBe('2.5e-30') // no floor: a weak emission is not printed as 0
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

test('ageing spec has 51 points and is not monotonic at the default design', () => {
  const store = open(); store.set({ scenario: { wear: 20, pulses: 9 } })
  const p = ageing(store.get())
  const { points } = p.series[0]!
  expect(points.map(([x]) => x)).toEqual(Array.from({ length: 51 }, (_, i) => 2 * i))
  const at = (wear: number) => points[wear / 2]![1]
  expect(at(60)).toBeLessThan(0.02 * at(0)); expect(at(100)).toBeGreaterThan(10 * at(60))
  expect(p.markers![0]!.x).toBe(20); expect(p.markers![0]!.y).toBeCloseTo(at(20), 12)
  expect(at(20)).toBeCloseTo(computeProxy(DEFAULT_DESIGN, { wear: 20, pulses: 9 }).emissionSummary.cepAmplitude, 12)
  expect(p.y.format!(at(0))).toBe('106 fA')
})

test('axes follow the data at any size: no floor made for normalized values', () => {
  const store = open()
  const tight = (p: PlotSpec) => {
    const peak = Math.max(...p.series.flatMap((s) => s.points.map(([, y]) => Math.abs(y))))
    expect(peak, p.title).toBeGreaterThan(0)
    expect(p.y.max / peak, p.title).toBeCloseTo(1.15, 10)
  }
  for (const duration of [5, 10, 30]) {
    store.set({ design: { ...DEFAULT_DESIGN, duration } })
    ;[...pulse(store.get()), cep(store.get()), ageing(store.get())].forEach(tight)
  }
  store.set({ design: { ...DEFAULT_DESIGN, pol: 70, energy: 10 } })
  ;[...pulse(store.get()), cep(store.get()), ageing(store.get())].forEach(tight)
  setMode(store, 'experimental'); act(store, { type: 'connect' }, tick)
  tight(live(store.get()))
  expect(live(store.get()).y).toMatchObject({ unit: '' })
  expect(live(store.get()).y.format!(0.0937)).toBe('93.7 fA')
})

test('live: message below 1 aA, at duration 30', () => {
  const store = open(); store.set({ design: { ...DEFAULT_DESIGN, duration: 30 } }); registerDesign(store)
  const message = 'This pulse is too long to give a measurable phase signal.'
  expect(live(store.get()).message).toBe(message)
  act(store, { type: 'connect' }, tick)
  expect(live(store.get()).message).toBe(message)
  act(store, { type: 'disturb', loss: 50 }, { type: 'start' })
  expect(live(store.get()).message).toContain('Safe Pause') // safety is said first
})

test('literature check: this design beside Yang 2020', () => {
  const store = open()
  expect(literature(store.get())).toEqual([
    ['Pulse', '10 fs', '10 fs'],
    ['CEP-sensitive current per pair', '106 fA', '1.3 pA, then 0.36 pA after degradation'],
    ['Share of total', '8.7 × 10⁻⁴', '10⁻⁴ to 10⁻⁵'],
  ])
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
  expect(Object.keys(numbers)).toEqual(['Field enhancement', 'Laser tuning', 'Peak local field', 'CEP-sensitive current', 'Share of total'])
  expect(numbers['Field enhancement']).toMatch(/^\+\d+\.\d\d×$/)
  expect(numbers['Laser tuning']).toMatch(/^[+-]\d+ %$/)
  expect(numbers['Peak local field']).toMatch(/^\+\d+\.\d V\/nm$/)
  expect(numbers['CEP-sensitive current']).toMatch(/^[+−]\d+(\.\d+)? [afpn]A$/)
  expect(numbers['Share of total']).toMatch(/^[+−][\d.]+ %$/)
})

test('key numbers: values of the default design', () => {
  expect(keyNumbers(open().get()).map((n) => n.value)).toEqual(['15.18×', '77 %', '21.2 V/nm', '106 fA', '0.087 %'])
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

test('a narrow phase axis is still graduated on both sides, an integer axis keeps whole numbers', () => {
  const phase = cep(open().get()).x
  expect(axisTicks(phase, 3)).toEqual([-100, 0, 100])
  expect(axisTicks({ label: 'n', unit: '', min: 1, max: 2, integer: true }, 2)).toEqual([1, 2])
})

test('a short value axis is still graduated away from zero', () => {
  for (const max of [34.5, 48.7, 5720, 1.15, 1.07e-13, 2.9e8]) {
    const ticks = valueTicks(-max, max, 2)
    expect(ticks.length, `±${max}`).toBeGreaterThanOrEqual(3)
    expect(ticks.every((t) => Math.abs(t) <= max)).toBe(true)
  }
  expect(valueTicks(-34.5, 34.5, 2)).toEqual([-20, 0, 20])
  expect(valueTicks(0, 100, 5)).toEqual(niceTicks(0, 100, 5))
})

test('too weak and too long are told apart, and no share is given for a current that is not measurable', () => {
  const store = open(); store.set({ design: { ...DEFAULT_DESIGN, pol: 90 } })
  expect(keyNumbers(store.get()).at(-1)!.value).toBe('—')
  expect(literature(store.get()).at(-1)![1]).toBe('—')
  registerDesign(store); act(store, { type: 'connect' }, tick)
  expect(live(store.get()).message).toBe('The local field is too weak to give a measurable current.')
})

test('ageing marks the pinned wear as well', () => {
  const store = open(); const { design, scenario } = store.get()
  store.set({ pinned: { design, scenario }, scenario: { wear: 20, pulses: 9 } })
  expect(ageing(store.get()).markers!.map((m) => m.x)).toEqual([0, 20])
})
