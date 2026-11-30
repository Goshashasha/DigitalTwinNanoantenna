import { MEASURABLE } from '../physics/emission'
import type { PhysicsResult } from '../physics/types'
import { activeResult, pinnedResult, type AppState } from '../state'
import { formatCurrent, formatPower } from '../ui/format'
import { referenceName, type PlotSpec, type Series } from './plot'

const curves = new WeakMap<PhysicsResult, [number, number][]>()

/** −180..180° every 2°. A 180° shift inverts the current, so only half of the circle is integrated. */
function points(r: PhysicsResult): [number, number][] {
  let curve = curves.get(r)
  if (!curve) {
    const half = Array.from({ length: 90 }, (_, i) => r.cepResponse(2 * i - 180))
    curve = Array.from({ length: 181 }, (_, i): [number, number] => [2 * i - 180, i % 180 < 90 ? half[i % 90]! : -half[i % 90]!])
    curves.set(r, curve)
  }
  return curve
}

export const CAPTION = 'Different device, array of pairs on glass. Order of magnitude only.'

/** Rows of the literature check: quantity, this design, Yang 2020. */
export function literature(s: AppState): [string, string, string][] {
  const { cepAmplitude, totalCurrent, share } = activeResult(s).emissionSummary
  return [
    ['Pulse', `${s.design.duration} fs`, '10 fs'],
    ['CEP-sensitive current per pair', formatCurrent(cepAmplitude), '1.3 pA, then 0.36 pA after degradation'],
    ['Share of total', totalCurrent < MEASURABLE ? '—' : formatPower(share), '10⁻⁴ to 10⁻⁵'],
  ]
}

export function spec(s: AppState): PlotSpec {
  const r = activeResult(s)
  const pinned = pinnedResult(s)
  const series: Series[] = [{ name: 'Response', color: 'var(--predicted)', dash: true, points: points(r) }]
  if (pinned) series.push({ name: referenceName('Reference', r, pinned, ' field'), color: 'var(--predicted)', dash: true, faint: true, points: points(pinned) })
  const high = 1.15 * Math.max(...series.flatMap((v) => v.points.map(([, y]) => Math.abs(y)))) || 1
  return {
    title: 'CEP response', badge: r.provenance.current, series,
    x: { label: 'Carrier-envelope phase', unit: 'deg', min: -180, max: 180 },
    y: { label: 'Current', unit: '', min: -high, max: high, format: formatCurrent },
    markers: [{ x: s.design.cep, y: r.cepResponse(s.design.cep), label: `CEP ${s.design.cep}°` }],
  }
}
