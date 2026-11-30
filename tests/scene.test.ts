import { expect, test } from 'vitest'
import { sceneSummary } from '../src/scene/antenna'
import { compress, diverging, sequential } from '../src/scene/colormap'
import { electronCount } from '../src/scene/electrons'
import { triangleOutline } from '../src/scene/geometry'
import { DEFAULT_DESIGN } from '../src/physics/types'
import { createStore, setMode } from '../src/state'
import { saveRecord } from '../src/storage/records'
import { createRecord } from '../src/twin/session'
import { memoryStorage } from './storage'

type Point = [number, number]
/** True when segments ab and cd cross at an interior point. */
function crosses(a: Point, b: Point, c: Point, d: Point) {
  const side = (p: Point, q: Point, r: Point) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]))
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0
}

test.each([[10, 220, 4], [3, 80, 25], [60, 400, 1]])('outline spans gap/2 to gap/2+length, finite, mirrored, no self crossing (%i, %i, %i)', (gap, length, radius) => {
  const right = triangleOutline(gap, length, radius, 1)
  const left = triangleOutline(gap, length, radius, -1)
  expect(right.flat().every(Number.isFinite)).toBe(true)
  const xs = right.map(([x]) => x)
  expect(Math.min(...xs)).toBeCloseTo(gap / 2, 8)
  expect(Math.max(...xs)).toBeCloseTo(gap / 2 + length, 8)
  expect(left).toEqual(right.map(([x, y]) => [-x, y]))
  const ys = right.map(([, y]) => y)
  expect(Math.max(...ys)).toBeCloseTo(-Math.min(...ys), 8)
  const n = right.length
  for (let i = 0; i < n; i++)
    for (let j = i + 2; j < n; j++)
      expect(crosses(right[i]!, right[(i + 1) % n]!, right[j]!, right[(j + 1) % n]!), `edges ${i} and ${j}`).toBe(false)
})

test('the tip is rounded with the given radius and tangent to both sides', () => {
  const outline = triangleOutline(10, 220, 4, 1)
  const centre: Point = [5 + 4, 0]
  const onCircle = outline.filter(([x, y]) => Math.abs(Math.hypot(x - centre[0], y - centre[1]) - 4) < 1e-8)
  expect(onCircle.length).toBeGreaterThan(8)
  // the straight sides leave the circle at the half angle atan(0.58)
  const [base, tangent] = outline
  expect((base![1] - tangent![1]) / (base![0] - tangent![0])).toBeCloseTo(0.58, 8)
})

const lightness = ([r, g, b]: [number, number, number]) => 0.2126 * r + 0.7152 * g + 0.0722 * b

test('diverging(0) is neutral, ends differ in lightness and hue; inputs are clamped', () => {
  const [r, g, b] = diverging(0)
  expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThanOrEqual(2)
  const low = diverging(-1), high = diverging(1)
  expect(Math.abs(lightness(high) - lightness(low))).toBeGreaterThan(30)
  expect(high[0]).toBeGreaterThan(high[2]) // warm
  expect(low[2]).toBeGreaterThan(low[0]) // cool
  expect(diverging(7)).toEqual(high); expect(diverging(-7)).toEqual(low); expect(diverging(Number.NaN)).toEqual(diverging(0))
})

test('sequential grows in lightness and clamps', () => {
  const steps = [0, 0.25, 0.5, 0.75, 1].map((v) => lightness(sequential(v)))
  expect([...steps].sort((a, b) => a - b)).toEqual(steps)
  expect(sequential(-1)).toEqual(sequential(0)); expect(sequential(2)).toEqual(sequential(1))
})

test('electronCount: zero emission → 0; peak forward → 24, +1; reverse → -1', () => {
  expect(electronCount({ forward: 0, reverse: 0 }, 0.4)).toEqual({ count: 0, direction: 0 })
  expect(electronCount({ forward: 0.4, reverse: 0 }, 0.4)).toEqual({ count: 24, direction: 1 })
  expect(electronCount({ forward: 0, reverse: 0.2 }, 0.4)).toEqual({ count: 12, direction: -1 })
  expect(electronCount({ forward: 9, reverse: 0 }, 0.4).count).toBe(24)
  expect(electronCount({ forward: 0, reverse: 0 }, 0)).toEqual({ count: 0, direction: 0 })
})

test('sceneSummary in Experimental says "Model, not measured" and gives gap, length, metal', () => {
  const st = memoryStorage()
  saveRecord(st, createRecord('ANT-001', { ...DEFAULT_DESIGN, gap: 14, length: 260, material: 'Cu' }))
  const store = createStore(st, () => 'now')
  expect(sceneSummary(store.get())).not.toContain('Model, not measured')
  setMode(store, 'experimental')
  const text = sceneSummary(store.get())
  expect(text).toContain('Model, not measured'); expect(text).toContain('14.0 nm'); expect(text).toContain('260 nm'); expect(text).toContain('Cu')
})

test('sceneSummary gives the thickness of the design', () => {
  const store = createStore(memoryStorage(), () => 'now')
  expect(sceneSummary(store.get())).toContain('20 nm thick')
  store.set({ design: { ...store.get().design, thickness: 45 } })
  expect(sceneSummary(store.get())).toContain('45 nm thick')
})

test('the square-root scale keeps the sign and lifts weak fields', () => {
  expect(compress(1)).toBe(1); expect(compress(-0.25)).toBe(-0.5); expect(compress(0)).toBe(0); expect(compress(9)).toBe(1)
  expect(compress(1 / 21.4)).toBeGreaterThan(0.2); expect(Math.abs(compress(Number.NaN))).toBe(0)
})
