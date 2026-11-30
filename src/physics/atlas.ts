// Enhancement of the 2D solver, interpolated in a table of 550 simulations (tools/atlas.ts; gold, index 1.27).
import atlas from './atlas.json'
import type { Metal } from './types'

const { gaps, lengths, radii, lambdas, values } = atlas
// at the default geometry Ag and Cu are within 1 % of Au, and Al 8 % below
const METAL: Record<Metal, number> = { Au: 1, Ag: 1, Cu: 1, Al: 0.92 }

/** Index of the cell and position in it, 0..1 inside the table. Below the first value the position is negative. */
function locate(axis: number[], v: number, log = false): [number, number] {
  let k = 0
  while (k < axis.length - 2 && v > axis[k + 1]!) k++
  const at = log ? Math.log : (x: number) => x
  return [k, (at(v) - at(axis[k]!)) / (at(axis[k + 1]!) - at(axis[k]!))]
}
const clamp = (v: number, axis: number[]) => Math.min(axis.at(-1)!, Math.max(axis[0]!, v))

/** Enhancement against wavelength for one geometry. Gaps under 5 nm extrapolate the smallest simulated ones. */
export function atlasSpectrum(gap: number, length: number, radius: number, material: Metal): (lambda: number) => number {
  const [g, fg] = locate(gaps, Math.min(gap, gaps.at(-1)!), true)
  const [l, fl] = locate(lengths, clamp(length, lengths))
  const [r, fr] = locate(radii, clamp(radius, radii))
  const row = lambdas.map((_, w) => {
    const at = (i: number, j: number, k: number) => values[(((i * lengths.length + j) * radii.length + k) * lambdas.length) + w]!
    const mix = (a: number, b: number, f: number) => a + (b - a) * f
    const face = (i: number) => mix(mix(at(i, l, r), at(i, l, r + 1), fr), mix(at(i, l + 1, r), at(i, l + 1, r + 1), fr), fl)
    return METAL[material] * mix(face(g), face(g + 1), fg)
  })
  return (lambda) => {
    // cubic between the tabulated wavelengths: a straight line would put every peak on one of them
    const [k, f] = locate(lambdas, clamp(lambda, lambdas))
    const b = row[k]!, c = row[k + 1]!, a = row[k - 1] ?? 2 * b - c, d = row[k + 2] ?? 2 * c - b
    return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)))
  }
}

/** Smallest gap of the simulations, nm. */
export const SMALLEST_GAP = gaps[0]!
export const ATLAS_INDEX = 1.27
