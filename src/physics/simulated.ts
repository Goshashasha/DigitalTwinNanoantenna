// The 2D FDTD runs of one geometry and pulse behind the interface of the formulas. Field in V/nm. The problem is
// linear: CEP, energy and polarization only combine and scale the runs.
import { currentDensity, emissionNotes, incidentPeak, netCurrent, summarize, WORK_FUNCTION, type EmissionInput, type EmissionSummary } from './emission'
import { C0, transfer, type RunInput, type RunOutput } from './fdtd'
import { effectiveGeometry, STEPS_PER_CYCLE } from './proxy'
import { RANGES, type Design, type FieldMap, type PhysicsResult, type Scenario } from './types'

/** Cosine and sine carrier runs with field frames, and the short pulse that gives the spectrum. */
export interface SimData { cos: RunOutput; sin: RunOutput; probe: RunOutput; dx: number }

/** Finest mesh used, nm: the one of Refine. */
export const REFINED = 2.5
const PROBE = { lambda: 1050, duration: 3 } // covers 700 to 1800 nm for any laser pulse

const { min, max } = RANGES.lambda
const LAMBDAS = Array.from({ length: (max - min) / 10 + 1 }, (_, i) => min + 10 * i)
const rad = (deg: number) => (deg * Math.PI) / 180

/** Mesh step in nm for an effective gap, null where the 2D mesh cannot hold it. */
export const meshFor = (gap: number): number | null => (gap < 5 ? null : Math.max(REFINED, Math.min(5, gap / 2)))

/** Everything a run depends on. */
export function simKey(d: Design, s: Scenario, dx: number): string {
  const { gap, radius } = effectiveGeometry(d, s)
  return [gap, radius, d.length, d.material, d.index, d.lambda, d.duration, dx].join('|')
}

export function runInputs(d: Design, s: Scenario, dx: number): { cos: RunInput; sin: RunInput; probe: RunInput } {
  const { gap, radius } = effectiveGeometry(d, s)
  const { length, material, index, lambda, duration } = d
  const base = { dx, gap, radius, length, material, index, lambda, duration, metal: true }
  return {
    cos: { ...base, quad: 0, frames: true },
    sin: { ...base, quad: 1, frames: true },
    probe: { ...base, ...PROBE, quad: 0, frames: false },
  }
}

// enhancement of one probe run at every tabulated wavelength, the same for any pulse, energy or polarization
const tables = new WeakMap<RunOutput, number[]>()
function table(probe: RunOutput): number[] {
  let values = tables.get(probe)
  if (!values) tables.set(probe, (values = LAMBDAS.map((l) => transfer(probe, l).enhancement)))
  return values
}

export function resultFromSim(d: Design, s: Scenario, data: SimData): PhysicsResult {
  const { gap, radius } = effectiveGeometry(d, s)
  const { cos, sin, probe, dx } = data
  const along = d.pol === 90 ? 0 : Math.abs(Math.cos(rad(d.pol))) // the in-plane component that drives the antenna
  const incident = incidentPeak(d)
  const scale = incident * along

  /** A recorded wave at time t, in fs from the incident peak: sample k is at (k + 1) * dt. */
  const sample = (wave: Float32Array, t: number) => {
    const x = (t + cos.tPeak) / cos.dt - 1
    const k = Math.floor(x)
    return k < 0 || k + 1 >= wave.length ? 0 : wave[k]! + (wave[k + 1]! - wave[k]!) * (x - k)
  }
  const combine = (a: Float32Array, b: Float32Array, t: number, phi: number) => Math.cos(phi) * sample(a, t) + Math.sin(phi) * sample(b, t)
  const local = (t: number, phi = rad(d.cep)) => scale * combine(cos.gapWave, sin.gapWave, t, phi)

  const phi = WORK_FUNCTION[d.material]
  const area = Math.PI * radius * d.thickness * 1e-18 // m², emitting tip surface
  const pulse: EmissionInput = {
    waveform: local, tMin: -2.2 * d.duration, tMax: cos.steps * cos.dt - cos.tPeak, dt: d.lambda / C0 / STEPS_PER_CYCLE,
    workFunction: phi, area, repMHz: d.rep,
  }
  let summary: EmissionSummary | undefined
  let map: FieldMap | undefined
  const summarized = () => (summary ??= summarize(pulse))

  const spectrum = (lambda: number) => {
    const values = table(probe)
    const x = Math.min(values.length - 1, Math.max(0, (lambda - min) / 10))
    const k = Math.min(values.length - 2, Math.floor(x))
    return along * (values[k]! + (values[k + 1]! - values[k]!) * (x - k))
  }
  const strongest = () => { const values = table(probe); return LAMBDAS[values.indexOf(Math.max(...values))]! }

  return {
    effectiveGap: gap,
    effectiveRadius: radius,
    get resonance() { return strongest() },
    get enhancement() { return spectrum(d.lambda) },
    incidentWaveform: (t) => incident * combine(cos.incWave, sin.incWave, t, rad(d.cep)),
    localWaveform: (t) => local(t),
    emission: (t) => {
      const F = local(t)
      return { forward: currentDensity(F, phi) * area * 1e6, reverse: currentDensity(-F, phi) * area * 1e6 }
    },
    cepResponse: (phiDeg) => netCurrent(pulse, rad(phiDeg)),
    get emissionSummary() { return summarized() },
    spectrum,
    get field() { return (map ??= fieldMap(data, rad(d.cep), scale, along)) },
    units: { field: 'V/nm', current: 'pA', emission: 'µA' },
    provenance: { field: 'simulated', enhancement: 'simulated', spectrum: 'simulated', current: 'estimated' },
    get notes() {
      const resonance = strongest()
      return [
        ...emissionNotes(summarized()),
        'Simulated in 2D: the metal is uniform through its thickness.',
        `Uniform surrounding index ${d.index}. The waveguide is not in the solver.`,
        ...(d.material === 'Al' ? ['Aluminium is approximate: up to 38 % error on its permittivity.'] : []),
        ...(radius < dx ? [`The tip radius is smaller than a mesh cell (${dx} nm).`] : []),
        ...(resonance === min || resonance === max ? [`Resonance outside ${min}–${max} nm`] : []),
      ]
    },
  }
}

/** The box of the run: total from the two frames, reference from the incident rows, one frame at a time. */
function fieldMap({ cos, sin, dx }: SimData, phi: number, scale: number, along: number): FieldMap {
  const { nx, ny, frameTimes } = cos
  const c = scale * Math.cos(phi), q = scale * Math.sin(phi)
  /** The recorded frame closest to t: half a femtosecond is too coarse to interpolate between two. */
  const nearest = (t: number) => frameTimes.reduce((best, v, f) => (Math.abs(v - t) < Math.abs(frameTimes[best]! - t) ? f : best), 0)
  const total = (f: number, p: number) => c * cos.frames[f]![p]! + q * sin.frames[f]![p]!
  const reference = (f: number, j: number) => c * cos.incRows[f]![j]! + q * sin.incRows[f]![j]!
  const peaks = { total: 0, reference: 0, induced: 0, enhancement: 0 }
  for (let f = 0; f < frameTimes.length; f++)
    for (let j = 0, p = 0; j < ny; j++) {
      const r = reference(f, j)
      peaks.reference = Math.max(peaks.reference, Math.abs(r))
      for (let i = 0; i < nx; i++, p++) {
        const v = total(f, p)
        peaks.total = Math.max(peaks.total, Math.abs(v))
        peaks.induced = Math.max(peaks.induced, Math.abs(v - r))
      }
    }
  for (const v of cos.enhancementMap!) peaks.enhancement = Math.max(peaks.enhancement, v * along)
  return {
    nx, ny, width: nx * dx, height: ny * dx,
    sample(layer, tFs, out) {
      if (layer === 'enhancement') {
        for (let p = 0; p < nx * ny; p++) out[p] = cos.enhancementMap![p]! * along
        return
      }
      const f = nearest(tFs)
      for (let j = 0, p = 0; j < ny; j++) {
        const r = reference(f, j)
        for (let i = 0; i < nx; i++, p++) out[p] = layer === 'reference' ? r : layer === 'total' ? total(f, p) : total(f, p) - r
      }
    },
    max: peaks,
  }
}
