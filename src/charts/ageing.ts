// CEP-sensitive current against hypothetical wear. It is not monotonic: nothing here may smooth or sort it.
// Curve and markers are quick estimates, even beside a simulated design: the two are never mixed.
import { computeProxy } from '../physics/proxy'
import type { Design } from '../physics/types'
import { estimateResult, type AppState } from '../state'
import { formatCurrent } from '../ui/format'
import type { PlotSpec, Series } from './plot'

const curves = new WeakMap<Design, [number, number][]>()

/** 51 wear values. The curve depends on the design alone, so moving the wear slider computes nothing again. */
function curve(design: Design): [number, number][] {
  let points = curves.get(design)
  if (!points) {
    points = Array.from({ length: 51 }, (_, i): [number, number] =>
      [2 * i, computeProxy(design, { wear: 2 * i, pulses: 0 }).emissionSummary.cepAmplitude])
    curves.set(design, points)
  }
  return points
}

export function spec(s: AppState): PlotSpec {
  const { wear } = s.scenario
  const at = (design: Design, w: number) => estimateResult(design, w).emissionSummary.cepAmplitude
  const series: Series[] = [{ name: 'CEP-sensitive current', color: 'var(--predicted)', dash: true, points: curve(s.design) }]
  if (s.pinned) series.push({ name: 'Reference', color: 'var(--text)', dash: true, faint: true, points: curve(s.pinned.design) })
  const here = at(s.design, wear)
  const there = s.pinned ? at(s.pinned.design, s.pinned.scenario.wear) : 0
  const high = 1.15 * Math.max(here, there, ...series.flatMap((v) => v.points.map(([, y]) => y))) || 1
  return {
    title: 'Ageing scenario', badge: 'estimated', series,
    x: { label: 'Hypothetical wear', unit: '%', min: 0, max: 100 },
    y: { label: 'CEP-sensitive current', unit: '', min: 0, max: high, format: formatCurrent },
    markers: [
      ...(s.pinned && s.pinned.scenario.wear !== wear ? [{ x: s.pinned.scenario.wear, y: there, label: `Reference, wear ${s.pinned.scenario.wear}%` }] : []),
      { x: wear, y: here, label: `Wear ${wear}%` },
    ],
  }
}
