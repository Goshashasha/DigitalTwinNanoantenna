// Quasi-static Fowler-Nordheim emission integrated over a pulse (spec section 8). Field in V/nm, currents in pA.
// Elementary law: no image charge, no space charge, every emitted electron is collected.
import type { Design, Metal } from './types'

const A = 1.541434e-6 // A eV V⁻²
const B = 6.83089 // eV^-1.5 V nm⁻¹

/** pA. One attoampere: below it a current is called not measurable, and ratios of currents mean nothing. */
export const MEASURABLE = 1e-6

/** eV. Michaelson, J. Appl. Phys. 48, 4729 (1977), polycrystalline values. */
export const WORK_FUNCTION: Record<Metal, number> = { Au: 5.1, Ag: 4.26, Cu: 4.65, Al: 4.28 }

/** Incident peak field in V/nm. Anchor: 190 pJ and 10 fs give 1.4 V/nm (Yang 2020); intensity ∝ energy / duration. */
export const incidentPeak = (d: Design) => 1.4 * Math.sqrt(((d.energy / 190) * 10) / d.duration)

// The two constants of the law for one metal, computed once per pulse: the law runs for every sample.
const prefactor = (phi: number) => (A / phi) * 1e18 // 1e18: V/nm squared to V/m squared
const barrier = (phi: number) => B * phi ** 1.5
const law = (a: number, b: number, F: number) => a * F * F * Math.exp(-b / F) // F > 0

/** A/m² for a field of F V/nm pulling electrons out of the surface. */
export const currentDensity = (F: number, phi: number) => (F > 0 ? law(prefactor(phi), barrier(phi), F) : 0)

export interface EmissionInput {
  /** Local field in V/nm. Linear in the carrier: f(t, φ) = f(t, 0) cos φ + f(t, π/2) sin φ. */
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

/** The assumptions every current rests on, and the warning of this pulse. */
export const emissionNotes = (summary: EmissionSummary) => [
  'Waveguide coupling and mode area are assumed equal to Yang 2020.',
  'No image charge, no space charge, every emitted electron is collected.',
  ...(summary.beyondRange ? ['Beyond the range where this simple law is reliable'] : []),
]

const samplings = new WeakMap<EmissionInput, [cosine: Float64Array, sine: Float64Array]>()

/** The field at tMin, tMin + dt … up to tMax, at any phase, from two samplings made once per input. */
function fieldAt(i: EmissionInput, phiRad: number): Float64Array {
  let pair = samplings.get(i)
  if (!pair) {
    const length = Math.floor((i.tMax - i.tMin) / i.dt) + 1
    const at = (phi: number) => {
      const field = new Float64Array(length)
      for (let n = 0; n < length; n++) field[n] = i.waveform(i.tMin + n * i.dt, phi)
      return field
    }
    samplings.set(i, (pair = [at(0), at(Math.PI / 2)]))
  }
  const [cosine, sine] = pair
  const c = Math.cos(phiRad), s = Math.sin(phiRad)
  const field = new Float64Array(cosine.length)
  for (let n = 0; n < field.length; n++) field[n] = cosine[n]! * c + sine[n]! * s
  return field
}

/** Average forward and reverse currents (pA) of a train of such pulses, and the largest field met. */
function currents(i: EmissionInput, field: Float64Array) {
  const a = prefactor(i.workFunction), b = barrier(i.workFunction)
  let forward = 0, reverse = 0, peak = 0
  for (let n = 0; n < field.length; n++) {
    // a sample pulls electrons one way only: the sign picks the surface
    const F = field[n]!, size = F < 0 ? -F : F
    if (F > 0) forward += law(a, b, size)
    else if (F < 0) reverse += law(a, b, size)
    if (size > peak) peak = size
  }
  // charge per pulse (A/m² × s × m²) × pulses per second, in pA
  const scale = i.dt * 1e-15 * i.area * i.repMHz * 1e6 * 1e12
  return { forward: forward * scale, reverse: reverse * scale, peak }
}

/** Forward minus reverse, pA. */
export function netCurrent(i: EmissionInput, phiRad: number): number {
  const { forward, reverse } = currents(i, fieldAt(i, phiRad))
  return forward - reverse
}

/** 32 phases: 16 computed over 0..π, the others follow from net(φ+π) = −net(φ) and an equal total. */
export function summarize(i: EmissionInput): EmissionSummary {
  const half = 16
  let re = 0, im = 0, total = 0, peakField = 0
  for (let k = 0; k < half; k++) {
    const phi = (k * Math.PI) / half
    const { forward, reverse, peak } = currents(i, fieldAt(i, phi))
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
