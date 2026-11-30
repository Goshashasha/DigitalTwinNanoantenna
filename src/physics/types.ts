import type { EmissionSummary } from './emission'

export type Metal = 'Au' | 'Ag' | 'Cu' | 'Al'

export interface Design {
  gap: number // nm
  length: number // nm
  radius: number // nm
  thickness: number // nm, metal film
  lambda: number // nm
  duration: number // fs, intensity FWHM
  energy: number // pJ
  cep: number // deg
  pol: number // deg
  rep: number // MHz
  material: Metal
  index: number // refractive index around the antenna, uniform: read by the simulation only
}

export interface Scenario {
  wear: number // %
  pulses: number // log10 of the pulse count
}

export interface Range { min: number; max: number; step: number; label: string; unit: string }

type RangeKey =
  | 'gap' | 'length' | 'radius' | 'thickness' | 'lambda' | 'duration' | 'energy' | 'cep' | 'pol' | 'rep' | 'index' | 'wear' | 'pulses'
  | 'time' | 'targetCep' | 'targetCeo' | 'tolCep' | 'tolCeo' | 'warn' | 'critical' | 'interval' | 'driftCep' | 'driftCeo' | 'loss'

const range = (label: string, unit: string, min: number, max: number, step = 1): Range => ({ label, unit, min, max, step })

export const RANGES: Record<RangeKey, Range> = {
  gap: range('Gap', 'nm', 3, 60),
  length: range('Length', 'nm', 80, 400),
  radius: range('Tip radius', 'nm', 1, 25),
  thickness: range('Metal thickness', 'nm', 5, 100),
  lambda: range('Wavelength', 'nm', 700, 1800),
  duration: range('Duration', 'fs', 3, 30, 0.5),
  energy: range('Pulse energy', 'pJ', 10, 400),
  cep: range('CEP', 'deg', -180, 180),
  pol: range('Polarization', 'deg', 0, 90),
  rep: range('Repetition rate', 'MHz', 1, 100),
  index: range('Surrounding index', '', 1, 2.5, 0.01),
  wear: range('Wear', '%', 0, 100),
  pulses: range('Pulse count (log10)', '', 0, 14, 0.1),
  time: range('Time', 'fs', -15, 15, 0.1),
  targetCep: range('Target CEP', 'deg', -180, 180),
  targetCeo: range('Target CEO', 'Hz', 0, 300),
  tolCep: range('CEP tolerance', 'deg', 1, 45),
  tolCeo: range('CEO tolerance', 'Hz', 0.1, 20, 0.1),
  warn: range('Service threshold', '%', 1, 80),
  critical: range('Critical threshold', '%', 2, 100),
  interval: range('Calibration interval', 's', 5, 120),
  driftCep: range('CEP disturbance', 'deg', -90, 90),
  driftCeo: range('CEO disturbance', 'Hz', -30, 30, 0.5),
  loss: range('Added sensitivity loss', '%', 0, 100),
}

export const DEFAULT_DESIGN: Design = { gap: 10, length: 220, radius: 4, thickness: 20, lambda: 1177, duration: 10, energy: 190, cep: 0, pol: 0, rep: 78, material: 'Au', index: 1.27 }
export const DEFAULT_SCENARIO: Scenario = { wear: 0, pulses: 9 }

export type Provenance = 'estimated' | 'simulated' | 'mock-measured'
export type FieldLayer = 'total' | 'reference' | 'induced' | 'enhancement'

export interface FieldMap {
  nx: number
  ny: number
  width: number // nm, centered on the gap
  height: number
  /** Row-major, length nx*ny, first row at y = -height/2. */
  sample(layer: FieldLayer, tFs: number, out: Float32Array): void
  max: Record<FieldLayer, number> // absolute bound over time
}

export interface PhysicsResult {
  effectiveGap: number // nm
  effectiveRadius: number // nm
  resonance: number // nm
  enhancement: number // amplitude ratio
  incidentWaveform(tFs: number): number // V/nm
  localWaveform(tFs: number): number // V/nm
  emission(tFs: number): { forward: number; reverse: number } // µA, both >= 0
  cepResponse(phiDeg: number): number // pA, net current at that CEP
  emissionSummary: EmissionSummary
  spectrum(lambdaNm: number): number
  field: FieldMap
  units: { field: 'normalized' | 'V/nm'; current: 'normalized' | 'pA'; emission: 'normalized' | 'µA' }
  provenance: Record<'field' | 'enhancement' | 'spectrum' | 'current', Provenance>
  notes: string[] // validity warnings shown to the user
}
