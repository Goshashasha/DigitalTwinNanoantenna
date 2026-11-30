// Geometry, resonance, enhancement and field map: heuristic formulas of the first prototype, with demonstration
// coefficients. The field is scaled to V/nm and its currents come from emission.ts.
import { currentDensity, emissionNotes, incidentPeak, netCurrent, summarize, WORK_FUNCTION, type EmissionInput, type EmissionSummary } from './emission'
import type { Design, FieldMap, Metal, PhysicsResult, Scenario } from './types'

const METAL_OFFSET: Record<Metal, number> = { Au: 0, Ag: -110, Cu: 55, Al: -210 } // nm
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
  const w = s.wear / 100
  const { gap, radius } = effectiveGeometry(d, s)
  const resonance = 780 + 1.7 * d.length + 1.8 * gap + METAL_OFFSET[d.material] + 70 * w
  const detuning = (lambda: number) => 1 + ((lambda - resonance) / 170) ** 2
  const enhancement = 1 + ((24 * Math.sqrt(10 / gap) * Math.exp(-radius / 25) * Math.abs(Math.cos(rad(d.pol)))) / detuning(d.lambda)) * (1 - 0.5 * w)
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
    resonance,
    enhancement,
    incidentWaveform: (t) => incident * wave(d, t),
    localWaveform: (t) => local(t),
    emission: (t) => {
      const F = local(t)
      return { forward: currentDensity(F, phi) * area * 1e6, reverse: currentDensity(-F, phi) * area * 1e6 }
    },
    cepResponse: (phiDeg) => netCurrent(pulse, rad(phiDeg)),
    get emissionSummary() { return summarized() },
    spectrum: (lambda) => 1 + ((enhancement - 1) * detuning(d.lambda)) / detuning(lambda),
    get field() { return (map ??= fieldMap(d, gap, radius, enhancement, incident)) },
    units: { field: 'V/nm', current: 'pA', emission: 'µA' },
    provenance: { field: 'estimated', enhancement: 'estimated', spectrum: 'estimated', current: 'estimated' },
    get notes() { return emissionNotes(summarized()) },
  }
}

/** Gaussian hotspot over a reference wave travelling along +y, in V/nm: amp is the incident peak. */
function fieldMap(d: Design, gap: number, radius: number, enhancement: number, amp: number): FieldMap {
  const nx = 161, ny = 121, width = 640, height = 480
  const sx = gap / 2 + radius, sy = gap / 2 + 2 * radius
  return {
    nx, ny, width, height,
    sample(layer, tFs, out) {
      const induced = (enhancement - 1) * amp * wave(d, tFs)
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
            : 1 + (enhancement - 1) * spot
        }
      }
    },
    max: { total: enhancement * amp, reference: amp, induced: (enhancement - 1) * amp, enhancement },
  }
}
