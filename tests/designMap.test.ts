import { expect, test } from 'vitest'
import { cellAt, currentJob, logUnit, mapGrid } from '../src/charts/designMap'
import { computeProxy } from '../src/physics/proxy'
import { DEFAULT_DESIGN, RANGES } from '../src/physics/types'

const scenario = { wear: 25, pulses: 9 }

test('58 gaps × 56 wavelengths over their ranges, each value the computed enhancement', () => {
  const grid = mapGrid(DEFAULT_DESIGN, scenario)
  expect(grid.gaps).toHaveLength(58); expect(grid.lambdas).toHaveLength(56)
  expect([grid.gaps[0], grid.gaps.at(-1)]).toEqual([RANGES.gap.min, RANGES.gap.max])
  expect([grid.lambdas[0], grid.lambdas.at(-1)]).toEqual([RANGES.lambda.min, RANGES.lambda.max])
  expect(grid.values).toHaveLength(58 * 56)
  for (const [g, l] of [[0, 0], [7, 24], [57, 55], [30, 3]] as const) {
    const expected = computeProxy({ ...DEFAULT_DESIGN, gap: grid.gaps[g]!, lambda: grid.lambdas[l]! }, scenario).enhancement
    expect(grid.values[g * 56 + l]).toBeCloseTo(expected, 4)
  }
  expect(grid.max).toBeCloseTo(Math.max(...grid.values), 4)
})

test('cellAt corners give the range ends and clamps outside', () => {
  expect(cellAt(0, 0)).toEqual({ gap: 3, lambda: 700 })
  expect(cellAt(1, 1)).toEqual({ gap: 60, lambda: 1800 })
  expect(cellAt(1, 0)).toEqual({ gap: 3, lambda: 1800 })
  expect(cellAt(-2, 5)).toEqual({ gap: 60, lambda: 700 })
})

test('the grid is computed in under 100 ms', () => {
  const start = performance.now()
  mapGrid({ ...DEFAULT_DESIGN, radius: 9 }, scenario)
  expect(performance.now() - start).toBeLessThan(100)
})

test('map current grid equals summarize for the same design at three cells', () => {
  const job = currentJob(DEFAULT_DESIGN, scenario)
  expect(job.gaps).toHaveLength(29); expect(job.lambdas).toHaveLength(28)
  expect([job.gaps[0], job.gaps.at(-1), job.lambdas[0], job.lambdas.at(-1)]).toEqual([3, 59, 700, 1780])
  expect(job.run(Infinity)).toBe(true)
  for (const [g, l] of [[0, 0], [4, 12], [28, 27]] as const) {
    const expected = computeProxy({ ...DEFAULT_DESIGN, gap: job.gaps[g]!, lambda: job.lambdas[l]! }, scenario).emissionSummary.cepAmplitude
    expect(job.values[g * 28 + l]).toBe(expected)
  }
  expect(job.max).toBe(Math.max(...job.values))
})

test('the current grid is computed in slices that keep to their budget', () => {
  const job = currentJob({ ...DEFAULT_DESIGN, duration: 30 }, scenario)
  const slices: number[] = []
  let finished = false
  while (!finished) {
    const start = performance.now()
    finished = job.run(8)
    slices.push(performance.now() - start)
    expect(job.done).toBeGreaterThan(0)
  }
  expect(job.done).toBe(29 * 28)
  expect(slices.length).toBeGreaterThan(1)
  expect(slices.sort((a, b) => a - b)[Math.floor(slices.length / 2)]).toBeLessThan(12)
})

test('logarithmic scale from 1 aA: nothing below it has a colour of the ramp', () => {
  expect(logUnit(1e-7, 10)).toBeNull()
  expect(logUnit(0, 10)).toBeNull()
  expect(logUnit(1e-6, 100)).toBeCloseTo(0, 10)
  expect(logUnit(100, 100)).toBeCloseTo(1, 10)
  expect(logUnit(1e-2, 100)).toBeCloseTo(0.5, 10)
  expect(logUnit(1e-6, 1e-6)).toBeCloseTo(1, 10)
})
