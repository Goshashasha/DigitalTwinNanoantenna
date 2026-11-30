// Test bench: fakes the physical world. Presets follow the current tolerances, thresholds and health.
import { degradation, type Action, type Session } from './session'

export type PresetId = 'small-phase' | 'large-phase' | 'frequency' | 'slight-wear' | 'severe-wear'
export interface Preset { label: string; action: Action; disabled?: string }

export function benchPresets(s: Session): Record<PresetId, Preset> {
  const { tolCep, tolCeo, warn, critical } = s.record.controls
  const worn = degradation(s)
  const offline = s.status === 'ready' || s.status === 'running' ? undefined
    : s.status === 'safe-pause' ? 'Service the antenna first' : 'Connect the antenna first'
  const drift = (label: string, quantity: { cep?: number; ceo?: number }): Preset =>
    ({ label, action: { type: 'disturb', ...quantity }, disabled: offline })
  const wear = (label: string, target: number): Preset => ({
    label,
    action: { type: 'disturb', loss: Math.max(0, target - worn) },
    disabled: offline ?? (worn >= target - 1e-9 ? `Degradation is already ${Math.round(worn)}%` : undefined),
  })
  return {
    'small-phase': drift('Small phase drift', { cep: tolCep / 2 }),
    'large-phase': drift('Large phase drift', { cep: Math.min(4 * tolCep, 120) }),
    frequency: drift('Frequency drift', { ceo: Math.min(4 * tolCeo, 30) }),
    'slight-wear': wear('Slight wear', (warn + critical) / 2),
    'severe-wear': wear('Severe wear', Math.min(critical + 5, 100)),
  }
}
