// Mock laser and photocurrent. No hardware: both curves are synthetic (README section 6).
import type { PhysicsResult } from '../physics/types'
import type { Session } from '../twin/session'

/** Phase in degrees at time t for a train with offset frequency ceo (Hz) and phase cep (deg). */
const phase = (ceo: number, cep: number, tMs: number) => 0.36 * ceo * tMs + cep

export function predictedCurrent(r: PhysicsResult, s: Session, tMs: number): number {
  const { targetCeo, targetCep } = s.record.controls
  return (r.cepResponse(phase(targetCeo, targetCep, tMs)) * s.record.refSensitivity) / 100
}

export function measuredCurrent(r: PhysicsResult, s: Session, tMs: number): number | null {
  if (s.status !== 'ready' && s.status !== 'running') return null
  return (r.cepResponse(phase(s.actualCeo, s.actualCep, tMs)) * s.record.sensitivity) / 100 + 0.015 * Math.sin(tMs * 17)
}

/** RMS difference over 0..40 ms relative to the predicted RMS, in percent. */
export function residualPct(r: PhysicsResult, s: Session): number | null {
  let difference = 0, reference = 0
  for (let i = 0; i <= 400; i++) {
    const measured = measuredCurrent(r, s, i / 10)
    if (measured === null) return null
    const predicted = predictedCurrent(r, s, i / 10)
    difference += (measured - predicted) ** 2
    reference += predicted ** 2
  }
  // a zero reference leaves nothing to compare with: the whole signal is residual
  return reference > 1e-18 ? 100 * Math.sqrt(difference / reference) : 100
}
