// The Drude fit of the solver against the tabulated optical constants (refractiveindex.info, public domain).
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { DRUDE } from '../src/physics/fdtd'

/** |eps_fit - eps| / |eps| of every tabulated row between 0.7 and 1.8 µm. */
function errors(metal: keyof typeof DRUDE): { wavelength: number; error: number }[] {
  const [einf, wp, g] = DRUDE[metal]
  return readFileSync(`tests/fixtures/nk/${metal}.yml`, 'utf8').split(/\r?\n/).flatMap((line) => {
    const [wavelength, n, k] = line.trim().split(/\s+/).map(Number)
    if (!/^\s+\d/.test(line) || !(wavelength! >= 0.7 && wavelength! <= 1.8)) return []
    const E = 1.239841984 / wavelength! // eV
    const re = einf - wp ** 2 / (E ** 2 + g ** 2), im = (wp ** 2 * g) / (E * (E ** 2 + g ** 2))
    const tre = n! ** 2 - k! ** 2, tim = 2 * n! * k!
    return [{ wavelength: wavelength!, error: Math.hypot(re - tre, im - tim) / Math.hypot(tre, tim) }]
  })
}

test.each(['Au', 'Ag', 'Cu'] as const)('%s: |eps_fit - eps| / |eps| below 5 %% for rows between 0.7 and 1.8 µm', (metal) => {
  const rows = errors(metal)
  console.log(`${metal}: ${rows.length} rows, largest error ${(100 * Math.max(...rows.map((r) => r.error))).toFixed(2)} %`)
  expect(rows.length).toBeGreaterThan(5)
  for (const r of rows) expect(r.error, `${r.wavelength} µm`).toBeLessThan(0.05)
})

test('Al: below 40 %, and above 20 % for at least one row under 0.9 µm (why the note exists)', () => {
  const rows = errors('Al')
  console.log(`Al: ${rows.length} rows, largest error ${(100 * Math.max(...rows.map((r) => r.error))).toFixed(1)} %`)
  expect(rows.length).toBeGreaterThan(5)
  for (const r of rows) expect(r.error, `${r.wavelength} µm`).toBeLessThan(0.4)
  expect(rows.some((r) => r.wavelength < 0.9 && r.error > 0.2)).toBe(true)
})
