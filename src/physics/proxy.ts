// Instant estimate: enhancement interpolated in a table of 2D simulations (atlas.ts), the waveform of the incident
// pulse (no resonant stretching), a drawn hot spot. The field is in V/nm and its currents come from emission.ts.
import { currentDensity, emissionNotes, incidentPeak, netCurrent, summarize, WORK_FUNCTION, type EmissionInput, type EmissionSummary } from './emission'
import { ATLAS_INDEX, atlasSpectrum, SMALLEST_GAP } from './atlas'
import { RANGES, type Design, type FieldMap, type PhysicsResult, type Scenario } from './types'

const LIGHT = 299.792458 // nm/fs
// 20 is enough for the first harmonic, but the current at one phase keeps an aliasing ripple above about 15 fs
export const STEPS_PER_CYCLE = 40
const rad = (deg: number) => (deg * Math.PI) / 180

export function wave(d: Design, tFs: number, phiDeg = d.cep): number {
  return Math.exp((-2 * Math.log(2) * tFs * tFs) / (d.duration * d.duration)) * Math.cos(((2 * Math.PI * LIGHT) / d.lambda) * tFs + rad(phiDeg))
}

export const exposureSeconds = (d: Design, s: Scenario) => 10 ** s.pulses / (d.rep * 1e6)

/** Hypothetical wear (0 to 1 inside) widens the gap and rounds the tips. */
export function effectiveGeometry(d: Design, s: Scenario): { gap: number; radius: number } {
  const w = s.wear / 100
  return { gap: d.gap * (1 + 0.65 * w), radius: d.radius + 12 * w }
}

export function computeProxy(d: Design, s: Scenario): PhysicsResult {
  const { gap, radius } = effectiveGeometry(d, s)
  const along = d.pol === 90 ? 0 : Math.abs(Math.cos(rad(d.pol))) // the in-plane component that drives the antenna
  const table = atlasSpectrum(gap, d.length, radius, d.material)
  const spectrum = (lambda: number) => along * table(lambda)
  const enhancement = spectrum(d.lambda)
  const incident = incidentPeak(d)
  const local = (t: number, phiDeg = d.cep) => incident * enhancement * wave(d, t, phiDeg)
  const phi = WORK_FUNCTION[d.material]
  const area = Math.PI * radius * d.thickness * 1e-18 // m², emitting tip surface
  const pulse: EmissionInput = {
    waveform: (t, phiRad) => local(t, (phiRad * 180) / Math.PI),
    tMin: -1.5 * d.duration, tMax: 1.5 * d.duration, dt: d.lambda / LIGHT / STEPS_PER_CYCLE, workFunction: phi, area, repMHz: d.rep,
  }
  // computed on first use: sliders and the design map create many results that never need them
  let summary: EmissionSummary | undefined
  let map: FieldMap | undefined
  const summarized = () => (summary ??= summarize(pulse))
  return {
    effectiveGap: gap,
    effectiveRadius: radius,
    get resonance() {
      let best: number = RANGES.lambda.min
      for (let l = best; l <= RANGES.lambda.max; l += 10) if (table(l) > table(best)) best = l
      return best
    },
    enhancement,
    incidentWaveform: (t) => incident * wave(d, t),
    localWaveform: (t) => local(t),
    emission: (t) => {
      const F = local(t)
      return { forward: currentDensity(F, phi) * area * 1e6, reverse: currentDensity(-F, phi) * area * 1e6 }
    },
    cepResponse: (phiDeg) => netCurrent(pulse, rad(phiDeg)),
    get emissionSummary() { return summarized() },
    spectrum,
    get field() { return (map ??= fieldMap(d, gap, radius, enhancement, incident, along)) },
    units: { field: 'V/nm', current: 'pA', emission: 'µA' },
    provenance: { field: 'estimated', enhancement: 'estimated', spectrum: 'estimated', current: 'estimated' },
    get notes() {
      return [
        ...emissionNotes(summarized()),
        'Interpolated from 2D simulations.',
        ...(gap < SMALLEST_GAP ? [`Extrapolated below the smallest simulated gap (${SMALLEST_GAP} nm).`] : []),
        ...(d.index !== ATLAS_INDEX ? [`The table of simulations is for a surrounding index of ${ATLAS_INDEX}.`] : []),
      ]
    },
  }
}

/** Gaussian hotspot over a reference wave travelling along +y, in V/nm. */
function fieldMap(d: Design, gap: number, radius: number, enhancement: number, peak: number, along: number): FieldMap {
  const nx = 161, ny = 121, width = 640, height = 480
  const amp = peak * along // the component of the incident field along the antenna
  const gain = (enhancement - along) * peak // what the antenna adds at the gap centre
  const sx = gap / 2 + radius, sy = gap / 2 + 2 * radius
  return {
    nx, ny, width, height,
    sample(layer, tFs, out) {
      const induced = gain * wave(d, tFs)
      for (let j = 0; j < ny; j++) {
        const y = (j * height) / (ny - 1) - height / 2
        const reference = amp * wave(d, tFs - y / LIGHT)
        for (let i = 0; i < nx; i++) {
          const x = (i * width) / (nx - 1) - width / 2
          const spot = Math.exp(-((x / sx) ** 2) - (y / sy) ** 2)
          out[j * nx + i] =
            layer === 'reference' ? reference
            : layer === 'induced' ? induced * spot
            : layer === 'total' ? reference + induced * spot
            : along + (enhancement - along) * spot
        }
      }
    },
    max: { total: enhancement * peak, reference: amp, induced: gain, enhancement },
  }
}
