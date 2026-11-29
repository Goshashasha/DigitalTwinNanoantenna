import type { AppState } from '../state'
import type { EventKind, TwinEvent } from '../twin/session'
import type { PlotSpec } from './plot'

export function spec(s: AppState): PlotSpec {
  const { history, controls } = s.session.record
  return {
    title: 'Sensitivity history', badge: 'mock-measured',
    x: { label: 'Calibration or service number', unit: '', min: 1, max: Math.max(2, history.length), integer: true },
    y: { label: 'Sensitivity', unit: '%', min: 0, max: 100 },
    series: [{ name: 'Sensitivity', color: 'var(--measured)', points: history.map((e, i) => [i + 1, e.sensitivity]) }],
    hLines: [
      { y: 100 - controls.warn, label: `Service threshold ${controls.warn}% loss`, color: 'var(--service)' },
      { y: 100 - controls.critical, label: `Critical threshold ${controls.critical}% loss`, color: 'var(--critical)' },
    ],
    message: history.length ? undefined : 'No calibration yet. Connect the antenna.',
  }
}

/** One mark per event kind: shape, then name. */
export const MARKS: Partial<Record<EventKind, { shape: string; name: string }>> = {
  correction: { shape: '▲', name: 'Correction' },
  calibration: { shape: '●', name: 'Calibration' },
  warning: { shape: '◆', name: 'Warning' },
  'safe-pause': { shape: '■', name: 'Safe Pause' },
  service: { shape: '✚', name: 'Service' },
}

/** Events of the timeline, oldest first. */
export const timeline = (s: AppState): TwinEvent[] => s.session.record.events.filter((e) => MARKS[e.kind]).reverse()
