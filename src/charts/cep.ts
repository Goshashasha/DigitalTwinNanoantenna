import type { PhysicsResult } from '../physics/types'
import { activeResult, pinnedResult, type AppState } from '../state'
import type { PlotSpec, Series } from './plot'

const points = (r: PhysicsResult) => Array.from({ length: 181 }, (_, i): [number, number] => [2 * i - 180, r.cepResponse(2 * i - 180)])

export function spec(s: AppState): PlotSpec {
  const r = activeResult(s)
  const pinned = pinnedResult(s)
  const series: Series[] = [{ name: 'Response', color: 'var(--predicted)', dash: true, points: points(r) }]
  if (pinned) series.push({ name: 'Reference', color: 'var(--predicted)', dash: true, faint: true, points: points(pinned) })
  const high = Math.max(1.2, 1.15 * Math.abs(r.response), 1.15 * Math.abs(pinned?.response ?? 0))
  return {
    title: 'CEP response', badge: r.provenance.current, series,
    x: { label: 'Carrier-envelope phase', unit: 'deg', min: -180, max: 180 },
    y: { label: 'Current', unit: 'norm.', min: -high, max: high },
    markers: [{ x: s.design.cep, y: r.cepResponse(s.design.cep), label: `CEP ${s.design.cep}°` }],
  }
}
