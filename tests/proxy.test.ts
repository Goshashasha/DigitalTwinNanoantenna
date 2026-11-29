import { expect, test } from 'vitest'
import { computeProxy, exposureSeconds, wave } from '../src/physics/proxy'
import { DEFAULT_DESIGN, DEFAULT_SCENARIO, RANGES, type Design } from '../src/physics/types'
import golden from './fixtures/legacy-golden.json'

test.each(golden)('matches the prototype', ({ input, out }) => {
  const { wear, ...d } = input as Design & { wear: number }; const r = computeProxy(d, { wear, pulses: 9 })
  expect(r.effectiveGap).toBeCloseTo(out.g, 10); expect(r.effectiveRadius).toBeCloseTo(out.r, 10)
  expect(r.resonance).toBeCloseTo(out.res, 10);  expect(r.enhancement).toBeCloseTo(out.enh, 10)
  expect(r.response).toBeCloseTo(out.a, 10);     expect(wave(d, 3.3)).toBeCloseTo(out.wave3, 10)
  expect(r.cepResponse(60)).toBeCloseTo(out.a * 0.5, 10)
  const l = r.localWaveform(3.3), e = r.emission(3.3)
  expect(l).toBeCloseTo(out.a * out.wave3, 10)
  expect(e.forward).toBeCloseTo(Math.max(l, 0) ** 6, 10); expect(e.reverse).toBeCloseTo(Math.max(-l, 0) ** 6, 10)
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
  const amp = r.response * 25 / r.enhancement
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
  expect(r.spectrum(r.resonance)).toBeGreaterThan(r.spectrum(r.resonance - 5))
  expect(r.spectrum(r.resonance)).toBeGreaterThan(r.spectrum(r.resonance + 5))
})

test('pulse count changes exposure only', () => {
  expect(exposureSeconds(DEFAULT_DESIGN, { wear: 0, pulses: 9 })).toBeCloseTo(12.82, 2)
  expect(exposureSeconds(DEFAULT_DESIGN, { wear: 0, pulses: 12 })).toBeCloseTo(12820.5, 0)
  const numbers = (pulses: number) => {
    const r = computeProxy(DEFAULT_DESIGN, { wear: 40, pulses })
    return [r.effectiveGap, r.effectiveRadius, r.resonance, r.enhancement, r.response, r.localWaveform(2), r.cepResponse(10), r.spectrum(900)]
  }
  expect(numbers(12)).toEqual(numbers(9))
})

test('every output is finite at the corners of RANGES', () => {
  const keys = ['gap', 'radius', 'pol', 'energy', 'duration', 'wear'] as const
  for (let mask = 0; mask < 2 ** keys.length; mask++) {
    const corner = Object.fromEntries(keys.map((k, i) => [k, mask & (1 << i) ? RANGES[k].max : RANGES[k].min])) as Record<(typeof keys)[number], number>
    const { wear, ...d } = corner
    const r = computeProxy({ ...DEFAULT_DESIGN, ...d }, { wear, pulses: 9 })
    const e = r.emission(0)
    const values = [r.effectiveGap, r.effectiveRadius, r.resonance, r.enhancement, r.response, r.incidentWaveform(0),
      r.localWaveform(0), e.forward, e.reverse, r.cepResponse(0), r.spectrum(700), r.spectrum(1800), ...Object.values(r.field.max)]
    expect(values.every(Number.isFinite), `corner ${mask}`).toBe(true)
    const out = new Float32Array(r.field.nx * r.field.ny)
    for (const layer of ['total', 'reference', 'induced', 'enhancement'] as const) {
      r.field.sample(layer, -15, out)
      expect(out.every(Number.isFinite), `corner ${mask} ${layer}`).toBe(true)
    }
  }
})

test('polarization 90 gives enhancement 1', () => {
  expect(computeProxy({ ...DEFAULT_DESIGN, pol: 90 }, DEFAULT_SCENARIO).enhancement).toBeCloseTo(1, 10)
})
