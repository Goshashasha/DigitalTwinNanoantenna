// Quasi-static Fowler-Nordheim emission integrated over a pulse (spec section 8). Field in V/nm, currents in pA.
// Elementary law: no image charge, no space charge, every emitted electron is collected.
import type { Design, Metal } from './types'

const A = 1.541434e-6 // A eV V⁻²
const B = 6.83089 // eV^-1.5 V nm⁻¹

/** eV. Michaelson, J. Appl. Phys. 48, 4729 (1977), polycrystalline values. */
export const WORK_FUNCTION: Record<Metal, number> = { Au: 5.1, Ag: 4.26, Cu: 4.65, Al: 4.28 }

/** Incident peak field in V/nm. Anchor: 190 pJ and 10 fs give 1.4 V/nm (Yang 2020); intensity ∝ energy / duration. */
export const incidentPeak = (d: Design) => 1.4 * Math.sqrt(((d.energy / 190) * 10) / d.duration)

/** A/m² for a field of F V/nm pulling electrons out of the surface. */
export const currentDensity = (F: number, phi: number) =>
  F > 0 ? (A / phi) * (F * 1e9) ** 2 * Math.exp((-B * phi ** 1.5) / F) : 0

export interface EmissionInput {
  /** Local field in V/nm. A phase shift of π must invert it. */
  waveform(tFs: number, phiRad: number): number
  tMin: number; tMax: number; dt: number // fs
  workFunction: number // eV
  area: number // m²
  repMHz: number
}

export interface EmissionSummary {
  peakField: number // V/nm, max |field| over time and phase
  cepAmplitude: number; cepPhaseDeg: number // pA, first harmonic of the net current against CEP
  totalCurrent: number // pA, forward + reverse, averaged over CEP
  share: number // cepAmplitude / totalCurrent, 0 when totalCurrent is 0
  beyondRange: boolean // peakField > phi²/1.44
}

/** Average forward and reverse currents (pA) of a train of pulses at one CEP, and the largest field met. */
function currents(i: EmissionInput, phiRad: number) {
  let forward = 0, reverse = 0, peak = 0
  const steps = Math.floor((i.tMax - i.tMin) / i.dt)
  for (let n = 0; n <= steps; n++) {
    const F = i.waveform(i.tMin + n * i.dt, phiRad)
    forward += currentDensity(F, i.workFunction)
    reverse += currentDensity(-F, i.workFunction)
    peak = Math.max(peak, Math.abs(F))
  }
  // charge per pulse (A/m² × s × m²) × pulses per second, in pA
  const scale = i.dt * 1e-15 * i.area * i.repMHz * 1e6 * 1e12
  return { forward: forward * scale, reverse: reverse * scale, peak }
}

/** Forward minus reverse, pA. */
export function netCurrent(i: EmissionInput, phiRad: number): number {
  const { forward, reverse } = currents(i, phiRad)
  return forward - reverse
}

/** 32 phases: 16 computed over 0..π, the others follow from net(φ+π) = −net(φ) and an equal total. */
export function summarize(i: EmissionInput): EmissionSummary {
  const half = 16
  let re = 0, im = 0, total = 0, peakField = 0
  for (let k = 0; k < half; k++) {
    const phi = (k * Math.PI) / half
    const { forward, reverse, peak } = currents(i, phi)
    re += (forward - reverse) * Math.cos(phi)
    im += (forward - reverse) * Math.sin(phi)
    total += forward + reverse
    peakField = Math.max(peakField, peak)
  }
  // (2/32) |Σ over 32 phases|, and that sum is twice the one over 16
  const cepAmplitude = Math.hypot(re, im) / (half / 2)
  const totalCurrent = total / half
  return {
    peakField, cepAmplitude, cepPhaseDeg: (Math.atan2(im, re) * 180) / Math.PI, totalCurrent,
    share: totalCurrent > 0 ? cepAmplitude / totalCurrent : 0,
    beyondRange: peakField > i.workFunction ** 2 / 1.44,
  }
}
