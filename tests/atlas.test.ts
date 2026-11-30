import { expect, test } from 'vitest'
import { atlasSpectrum } from '../src/physics/atlas'
import atlas from '../src/physics/atlas.json'
import { runFdtd, transfer } from '../src/physics/fdtd'
import { computeProxy } from '../src/physics/proxy'
import { meshFor, runInputs } from '../src/physics/simulated'
import { DEFAULT_DESIGN, DEFAULT_SCENARIO } from '../src/physics/types'

const at = (gap: number, length: number, radius: number, lambda = 1177) => atlasSpectrum(gap, length, radius, 'Au')(lambda)

test('complete, positive, and exact on the grid', () => {
  const { gaps, lengths, radii, lambdas, values } = atlas
  expect(values).toHaveLength(gaps.length * lengths.length * radii.length * lambdas.length)
  expect(values.every((v) => v > 0 && v < 100)).toBe(true)
  for (const [g, l, r, w] of [[0, 0, 0, 0], [3, 6, 1, 9], [10, 9, 4, 22], [5, 3, 2, 12]] as const)
    expect(at(gaps[g]!, lengths[l]!, radii[r]!, lambdas[w]!)).toBeCloseTo(values[((g * lengths.length + l) * radii.length + r) * lambdas.length + w]!, 10)
})

test.each([[10, 140, 4], [11, 150, 5], [25, 200, 10], [7, 130, 3]])('within 8 %% of a fresh simulation: gap %d, length %d, radius %d', (gap, length, radius) => {
  const d = { ...DEFAULT_DESIGN, gap, length, radius }
  const run = runFdtd(runInputs(d, DEFAULT_SCENARIO, meshFor(gap)!).probe)
  const errors = [900, 1177, 1500].map((l) => at(gap, length, radius, l) / transfer(run, l).enhancement - 1)
  console.log(`atlas error ${gap}/${length}/${radius}: ${errors.map((e) => (100 * e).toFixed(1)).join(', ')} %`)
  for (const e of errors) expect(Math.abs(e)).toBeLessThan(0.08)
})

test('the estimate is close to the simulation at the default design', () => {
  expect(Math.abs(computeProxy(DEFAULT_DESIGN, DEFAULT_SCENARIO).enhancement / 15.19 - 1)).toBeLessThan(0.02)
  expect(Math.abs(computeProxy({ ...DEFAULT_DESIGN, length: 140 }, DEFAULT_SCENARIO).resonance - 1170)).toBeLessThanOrEqual(30)
})

test('continuous across grid values, extrapolated under 5 nm, held outside the other ranges', () => {
  for (const g of [8, 12, 20]) expect(at(g - 1e-6, 150, 5)).toBeCloseTo(at(g + 1e-6, 150, 5), 4)
  expect(at(3, 140, 4)).toBeGreaterThan(at(5, 140, 4)); expect(at(3, 140, 4)).toBeLessThan(2 * at(5, 140, 4))
  expect(at(10, 60, 4)).toBe(at(10, 80, 4)); expect(at(10, 140, 50)).toBe(at(10, 140, 37))
})

test('notes of the estimate', () => {
  const notes = (patch: object) => computeProxy({ ...DEFAULT_DESIGN, ...patch }, DEFAULT_SCENARIO).notes.join(' ')
  expect(notes({})).toContain('Interpolated from 2D simulations.'); expect(notes({})).not.toContain('Extrapolated')
  expect(notes({ gap: 4 })).toContain('Extrapolated'); expect(notes({ index: 1.5 })).toContain('surrounding index of 1.27')
})
