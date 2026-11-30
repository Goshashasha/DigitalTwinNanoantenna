import { expect, test } from 'vitest'
import { currentDensity, incidentPeak } from '../src/physics/emission'
import { computeProxy, exposureSeconds, wave } from '../src/physics/proxy'
import { DEFAULT_DESIGN, DEFAULT_SCENARIO, RANGES, type Design, type PhysicsResult } from '../src/physics/types'
import golden from './fixtures/legacy-golden.json'

// the resonance and enhancement formulas of the prototype are gone: the table of simulations contradicts them
test.each(golden)('geometry and waveform match the prototype', ({ input, out }) => {
  const { wear, ...rest } = input as Omit<Design, 'thickness' | 'index'> & { wear: number }; const d = { ...rest, thickness: 20, index: 1.27 }
  const r = computeProxy(d, { wear, pulses: 9 })
  expect(r.effectiveGap).toBeCloseTo(out.g, 10); expect(r.effectiveRadius).toBeCloseTo(out.r, 10)
  expect(wave(d, 3.3)).toBeCloseTo(out.wave3, 10)
})

test('total = reference + induced, and equals enh*amp*wave at the gap centre', () => {
  const r = computeProxy(DEFAULT_DESIGN, DEFAULT_SCENARIO)
  const { nx, ny, width, height } = r.field
  expect([nx, ny, width, height]).toEqual([161, 121, 640, 480])
  const t = 1.7
  const total = new Float32Array(nx * ny), ref = new Float32Array(nx * ny), ind = new Float32Array(nx * ny), enh = new Float32Array(nx * ny)
  r.field.sample('total', t, total); r.field.sample('reference', t, ref); r.field.sample('induced', t, ind); r.field.sample('enhancement', t, enh)
  for (let k = 0; k < nx * ny; k += 97) expect(total[k]).toBeCloseTo(ref[k]! + ind[k]!, 5)
  const centre = 60 * nx + 80
  const amp = incidentPeak(DEFAULT_DESIGN)
  expect(total[centre]).toBeCloseTo(r.enhancement * amp * wave(DEFAULT_DESIGN, t), 5)
  expect(enh[centre]).toBeCloseTo(r.enhancement, 4)
  for (const [layer, values] of [['total', total], ['reference', ref], ['induced', ind], ['enhancement', enh]] as const)
    expect(Math.max(...values.map(Math.abs))).toBeLessThanOrEqual(r.field.max[layer] * (1 + 1e-6))
  // the reference wave travels along +y
  expect(ref[(60 + 20) * nx]).toBeCloseTo(amp * wave(DEFAULT_DESIGN, t - 80 / 299.792458), 5)
})

test('spectrum peaks at resonance and equals enhancement at the laser wavelength', () => {
  const r = computeProxy(DEFAULT_DESIGN, DEFAULT_SCENARIO)
  expect(r.spectrum(DEFAULT_DESIGN.lambda)).toBeCloseTo(r.enhancement, 10)
  const tuned = proxy({ length: 140 })
  for (const step of [-30, 30]) expect(tuned.spectrum(tuned.resonance)).toBeGreaterThan(tuned.spectrum(tuned.resonance + step))
})

test('pulse count changes exposure only', () => {
  expect(exposureSeconds(DEFAULT_DESIGN, { wear: 0, pulses: 9 })).toBeCloseTo(12.82, 2)
  expect(exposureSeconds(DEFAULT_DESIGN, { wear: 0, pulses: 12 })).toBeCloseTo(12820.5, 0)
  const numbers = (pulses: number) => {
    const r = computeProxy(DEFAULT_DESIGN, { wear: 40, pulses })
    return [r.effectiveGap, r.effectiveRadius, r.resonance, r.enhancement, r.emissionSummary.cepAmplitude, r.localWaveform(2), r.cepResponse(10), r.spectrum(900)]
  }
  expect(numbers(12)).toEqual(numbers(9))
})

test('every output is finite at the corners of RANGES', () => {
  const keys = ['gap', 'radius', 'pol', 'energy', 'duration', 'thickness', 'wear'] as const
  for (let mask = 0; mask < 2 ** keys.length; mask++) {
    const corner = Object.fromEntries(keys.map((k, i) => [k, mask & (1 << i) ? RANGES[k].max : RANGES[k].min])) as Record<(typeof keys)[number], number>
    const { wear, ...d } = corner
    const r = computeProxy({ ...DEFAULT_DESIGN, ...d }, { wear, pulses: 9 })
    const e = r.emission(0)
    const values = [r.effectiveGap, r.effectiveRadius, r.resonance, r.enhancement, ...summaryNumbers(r), r.incidentWaveform(0),
      r.localWaveform(0), e.forward, e.reverse, r.cepResponse(0), r.spectrum(700), r.spectrum(1800), ...Object.values(r.field.max)]
    expect(values.every(Number.isFinite), `corner ${mask}`).toBe(true)
    const out = new Float32Array(r.field.nx * r.field.ny)
    for (const layer of ['total', 'reference', 'induced', 'enhancement'] as const) {
      r.field.sample(layer, -15, out)
      expect(out.every(Number.isFinite), `corner ${mask} ${layer}`).toBe(true)
    }
  }
})

test('polarization 90 drives nothing, 60 half as much, as in the simulation', () => {
  expect(proxy({ pol: 90 }).enhancement).toBe(0)
  expect(proxy({ pol: 60 }).enhancement / proxy().enhancement).toBeCloseTo(0.5, 10)
})

const summaryNumbers = (r: PhysicsResult) => {
  const { beyondRange: _flag, ...numbers } = r.emissionSummary
  return Object.values(numbers)
}
const proxy = (patch: Partial<Design> = {}, wear = 0) => computeProxy({ ...DEFAULT_DESIGN, ...patch }, { wear, pulses: 9 })
const within = (value: number, expected: number) => expect(Math.abs(value / expected - 1), `${value} for ${expected}`).toBeLessThan(0.01)

test('default design: cepAmplitude 0.1056 pA, total 121.7 pA, peak field 21.3 V/nm, within 1 %', () => {
  const r = proxy(), s = r.emissionSummary
  within(s.cepAmplitude, 0.1056); within(s.totalCurrent, 121.7); within(s.peakField, 21.26)
  expect(r.units).toEqual({ field: 'V/nm', current: 'pA', emission: 'µA' })
  expect(r.emissionSummary).toBe(s) // computed once and kept
})

test('localWaveform(0) = incidentPeak * enhancement for cep 0', () => {
  const r = proxy({ energy: 300 })
  expect(r.localWaveform(0)).toBeCloseTo(incidentPeak({ ...DEFAULT_DESIGN, energy: 300 }) * r.enhancement, 10)
  expect(r.incidentWaveform(0)).toBeCloseTo(incidentPeak({ ...DEFAULT_DESIGN, energy: 300 }), 10)
})

test('emission is the current of the tip in µA, area pi * radius * thickness', () => {
  const r = proxy(), area = Math.PI * 4 * 20 * 1e-18
  expect(r.emission(0).forward / (currentDensity(r.localWaveform(0), 5.1) * area * 1e6)).toBeCloseTo(1, 10)
  expect(r.emission(0).reverse).toBe(0)
  const back = r.localWaveform(2)
  expect(back).toBeLessThan(0)
  expect(r.emission(2).reverse / (currentDensity(-back, 5.1) * area * 1e6)).toBeCloseTo(1, 10)
})

test('cepResponse is the net current at that phase: inverted by 180 degrees', () => {
  const r = proxy({ duration: 6 })
  expect((r.cepResponse(40) + r.cepResponse(220)) / r.cepResponse(40)).toBeCloseTo(0, 8)
  expect(Math.max(...Array.from({ length: 36 }, (_, i) => r.cepResponse(10 * i))) / r.emissionSummary.cepAmplitude).toBeCloseTo(1, 1)
})

test('wear is not monotonic at 10 fs: it can lower the signal then raise it, or the reverse', () => {
  const [a, b, c, d] = [0, 20, 60, 80].map((wear) => proxy({}, wear).emissionSummary.cepAmplitude)
  within(a!, 0.1056); within(b!, 0.0802); within(c!, 0.00095); within(d!, 0.0199)
  expect(proxy({ gap: 6 }, 20).emissionSummary.cepAmplitude).toBeGreaterThan(5 * proxy({ gap: 6 }).emissionSummary.cepAmplitude)
})

test('polarization 90, energy 10, duration 30: finite everywhere, share not NaN', () => {
  const r = proxy({ pol: 90, energy: 10, duration: 30 })
  expect([...summaryNumbers(r), r.cepResponse(0), r.emission(0).forward, r.emission(0).reverse].every(Number.isFinite)).toBe(true)
  expect(Number.isNaN(r.emissionSummary.share)).toBe(false)
})

test('thickness 40 doubles every current', () => {
  const thin = proxy({ duration: 6 }), thick = proxy({ duration: 6, thickness: 40 })
  const currents = (r: PhysicsResult) => [r.emissionSummary.cepAmplitude, r.emissionSummary.totalCurrent, r.cepResponse(30), r.emission(0).forward]
  currents(thick).forEach((v, i) => expect(v / currents(thin)[i]!).toBeCloseTo(2, 10))
  expect(thick.emissionSummary.peakField).toBe(thin.emissionSummary.peakField)
})

test('the notes; the range note disappears at enhancement small enough', () => {
  expect(proxy().notes).toEqual([
    'Waveguide coupling and mode area are assumed equal to Yang 2020.',
    'No image charge, no space charge, every emitted electron is collected.',
    'Beyond the range where this simple law is reliable',
    'Interpolated from 2D simulations.',
  ])
  expect(proxy({ pol: 90 }).notes).toHaveLength(3)
})

test('field reference layer peaks at incidentPeak', () => {
  const r = proxy({ energy: 300 }), peak = incidentPeak({ ...DEFAULT_DESIGN, energy: 300 })
  expect(r.field.max.reference).toBeCloseTo(peak, 10)
  const { nx, ny } = r.field, out = new Float32Array(nx * ny)
  r.field.sample('reference', 0, out)
  expect(Math.max(...out)).toBeCloseTo(peak, 5)
})

test('no aliasing ripple: the current at one phase follows its first harmonic at 15 fs', () => {
  const r = proxy({ duration: 15 }), { cepAmplitude, cepPhaseDeg } = r.emissionSummary
  for (const deg of [0, 18, 47, 90, 133, 170])
    expect(Math.abs(r.cepResponse(deg) / cepAmplitude - Math.cos(((deg - cepPhaseDeg) * Math.PI) / 180)), `${deg}`).toBeLessThan(0.02)
})
