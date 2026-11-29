import { expect, test } from 'vitest'
import { cellAt, mapGrid } from '../src/charts/designMap'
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
