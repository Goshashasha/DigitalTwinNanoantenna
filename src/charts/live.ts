import { measuredCurrent, predictedCurrent } from '../adapters/mock'
import { MEASURABLE } from '../physics/emission'
import { activeResult, type AppState } from '../state'
import { formatCurrent } from '../ui/format'
import type { PlotSpec } from './plot'

const TIMES = Array.from({ length: 401 }, (_, i) => i / 10)

export function spec(s: AppState): PlotSpec {
  const r = activeResult(s)
  const { session } = s
  const predicted = TIMES.map((t): [number, number] => [t, predictedCurrent(r, session, t)])
  const measured = TIMES.flatMap((t): [number, number][] => {
    const value = measuredCurrent(r, session, t)
    return value === null ? [] : [[t, value]]
  })
  const high = 1.15 * Math.max(...[...predicted, ...measured].map(([, y]) => Math.abs(y))) || 1
  return {
    title: 'Photocurrent', badge: 'mock-measured',
    x: { label: 'Measurement time', unit: 'ms', min: 0, max: 40 },
    y: { label: 'Current', unit: '', min: -high, max: high, format: formatCurrent },
    series: [
      { name: 'Predicted', color: 'var(--predicted)', dash: true, points: predicted },
      { name: 'Mock measured', color: 'var(--measured)', points: measured },
    ],
    fillBetween: measured.length ? [0, 1] : undefined,
    message: session.status === 'safe-pause' ? 'Safe Pause: laser stopped, no measured current.'
      : r.emissionSummary.totalCurrent < MEASURABLE ? 'The local field is too weak to give a measurable current.'
      : r.emissionSummary.cepAmplitude < MEASURABLE ? 'This pulse is too long to give a measurable phase signal.'
      : session.status === 'disconnected' ? 'Connect the antenna to measure.'
      : session.status === 'calibrating' ? 'Calibrating: no measurement yet.'
      : undefined,
  }
}
