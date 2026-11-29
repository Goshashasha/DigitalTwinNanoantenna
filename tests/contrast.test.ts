// WCAG contrast of every colour pair in use: text 4.5:1, graphics 3:1.
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { FAINT } from '../src/charts/plot'
import { spec as ageing } from '../src/charts/ageing'
import { spec as cep } from '../src/charts/cep'
import { spec as pulse } from '../src/charts/pulse'
import { spec as spectrum } from '../src/charts/spectrum'
import { createStore } from '../src/state'
import { memoryStorage } from './storage'

const css = readFileSync('src/styles.css', 'utf8')
const hex = (name: string) => {
  if (name.startsWith('#')) return name
  const found = new RegExp(`--${name}: (#[0-9a-fA-F]{6});`).exec(css)
  if (!found) throw new Error(`no token --${name}`)
  return found[1]!
}
const channels = (c: string) => [1, 3, 5].map((i) => parseInt(hex(c).slice(i, i + 2), 16))
const luminance = (rgb: number[]) => rgb
  .map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i]!, 0)
const ratio = (a: number[], b: number[]) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi! + 0.05) / (lo! + 0.05)
}

const text: [string, string][] = [
  ['text', 'bg'], ['text', 'panel'], ['text', 'raised'], ['text', 'selection'],
  ['text-2', 'bg'], ['text-2', 'panel'], ['text-2', 'raised'], ['critical', 'panel'],
  ['text', '#454545'], // button hover
  ['text', '#275d93'], // primary button hover
  ['text', '#4a2424'], // Safe Pause banner
]
test.each(text)('text %s on %s reaches 4.5:1', (front, back) => {
  expect(ratio(channels(front), channels(back))).toBeGreaterThanOrEqual(4.5)
})

const graphics: [string, string][] = [
  ['predicted', 'panel'], ['predicted', 'bg'], ['measured', 'panel'], ['measured', 'bg'],
  ['service', 'panel'], ['service', 'raised'], ['critical', 'panel'], ['critical', '#4a2424'],
  ['edge', 'panel'], ['edge', 'bg'], ['focus', 'panel'], ['focus', 'bg'], ['focus', 'raised'],
  ['gold', '#17191c'], // metal on the 3D background
]
test.each(graphics)('graphic %s on %s reaches 3:1', (front, back) => {
  expect(ratio(channels(front), channels(back))).toBeGreaterThanOrEqual(3)
})

test.each(['predicted', 'text', 'text-2'])('a faint reference line in %s still reaches 3:1 on the panel', (token) => {
  const mixed = channels(token).map((v, i) => FAINT * v + (1 - FAINT) * channels('panel')[i]!)
  expect(ratio(mixed, channels('panel'))).toBeGreaterThanOrEqual(3)
})

test('the pinned reference is a prediction, so it is dashed like one', () => {
  const store = createStore(memoryStorage(), () => 'now')
  store.set({ pinned: { design: store.get().design, scenario: store.get().scenario } })
  const s = store.get()
  const references = [...pulse(s), cep(s), spectrum(s), ageing(s)].flatMap((p) => p.series.filter((x) => x.faint))
  expect(references).toHaveLength(5)
  expect(references.every((x) => x.dash)).toBe(true)
})

test('metric tiles sit on the background, where the badge colours pass', () => {
  expect(css).toMatch(/\.metrics > div \{ background: var\(--bg\)/)
})
