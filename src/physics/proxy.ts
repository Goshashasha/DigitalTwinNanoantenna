// Heuristic formulas of the first prototype, ported unchanged. Coefficients are demonstration constants.
import type { Design, FieldMap, Metal, PhysicsResult, Scenario } from './types'

const METAL_OFFSET: Record<Metal, number> = { Au: 0, Ag: -110, Cu: 55, Al: -210 } // nm
const LIGHT = 299.792458 // nm/fs
const rad = (deg: number) => (deg * Math.PI) / 180

export function wave(d: Design, tFs: number, phiDeg = d.cep): number {
  return Math.exp((-2 * Math.log(2) * tFs * tFs) / (d.duration * d.duration)) * Math.cos(((2 * Math.PI * LIGHT) / d.lambda) * tFs + rad(phiDeg))
}

export const wearSensitivity = (wear: number) => 100 * (1 - (0.65 * wear) / 100)
export const exposureSeconds = (d: Design, s: Scenario) => 10 ** s.pulses / (d.rep * 1e6)

export function computeProxy(d: Design, s: Scenario): PhysicsResult {
  const w = s.wear / 100
  const gap = d.gap * (1 + 0.65 * w)
  const radius = d.radius + 12 * w
  const resonance = 780 + 1.7 * d.length + 1.8 * gap + METAL_OFFSET[d.material] + 70 * w
  const detuning = (lambda: number) => 1 + ((lambda - resonance) / 170) ** 2
  const enhancement = 1 + ((24 * Math.sqrt(10 / gap) * Math.exp(-radius / 25) * Math.abs(Math.cos(rad(d.pol)))) / detuning(d.lambda)) * (1 - 0.5 * w)
  const amp = Math.sqrt(((d.energy / 190) * 10) / d.duration)
  const response = (amp * enhancement) / 25
  const local = (t: number) => response * wave(d, t)
  return {
    effectiveGap: gap,
    effectiveRadius: radius,
    resonance,
    enhancement,
    response,
    incidentWaveform: (t) => wave(d, t),
    localWaveform: local,
    emission: (t) => ({ forward: Math.max(local(t), 0) ** 6, reverse: Math.max(-local(t), 0) ** 6 }),
    cepResponse: (phi) => response * Math.cos(rad(phi)),
    spectrum: (lambda) => 1 + ((enhancement - 1) * detuning(d.lambda)) / detuning(lambda),
    field: fieldMap(d, gap, radius, enhancement, amp),
    units: { field: 'normalized', current: 'normalized' },
    provenance: { field: 'estimated', enhancement: 'estimated', spectrum: 'estimated', current: 'estimated' },
    notes: [],
  }
}

/** Gaussian hotspot over a reference wave travelling along +y, normalized to the incident peak. */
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
