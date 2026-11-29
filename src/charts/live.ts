import { measuredCurrent, predictedCurrent } from '../adapters/mock'
import { activeResult, type AppState } from '../state'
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
  const high = Math.max(1.2, 1.15 * Math.max(...[...predicted, ...measured].map(([, y]) => Math.abs(y))))
  return {
    title: 'Photocurrent', badge: 'mock-measured',
    x: { label: 'Measurement time', unit: 'ms', min: 0, max: 40 },
    y: { label: 'Current', unit: 'norm.', min: -high, max: high },
    series: [
      { name: 'Predicted', color: 'var(--predicted)', dash: true, points: predicted },
      { name: 'Mock measured', color: 'var(--measured)', points: measured },
    ],
    fillBetween: measured.length ? [0, 1] : undefined,
    message: session.status === 'safe-pause' ? 'Safe Pause: laser stopped, no measured current.'
      : session.status === 'disconnected' ? 'Connect the antenna to measure.'
      : session.status === 'calibrating' ? 'Calibrating: no measurement yet.'
      : undefined,
  }
}
