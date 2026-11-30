// How well the laser falls on the best response of the antenna.
import { RANGES, type PhysicsResult } from './types'

/** Response at a wavelength over the best response of the antenna, 0..1. Null when it does not respond at all. */
export function laserShare(r: PhysicsResult, lambda: number): number | null {
  const best = r.spectrum(r.resonance)
  return best > 0 ? r.spectrum(lambda) / best : null
}

/** Whole percent, rounded down: 95 % is only shown once it is reached. */
export const sharePercent = (share: number) => Math.floor(100 * share + 1e-9)

/** "at 1170 nm", or at the edge of the laser range. */
export const bestAt = (r: PhysicsResult) =>
  `at ${r.resonance === RANGES.lambda.max ? 'or beyond ' : r.resonance === RANGES.lambda.min ? 'or below ' : ''}${r.resonance.toFixed(0)} nm`
