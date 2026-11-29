import { wearSensitivity } from '../physics/proxy'
import type { AppState } from '../state'
import type { PlotSpec, Series } from './plot'

export function spec(s: AppState): PlotSpec {
  const { wear } = s.scenario
  const series: Series[] = [{
    name: 'Sensitivity', color: 'var(--predicted)', dash: true,
    points: Array.from({ length: 101 }, (_, w): [number, number] => [w, wearSensitivity(w)]),
  }]
  // the curve is the same for every design: the reference is where the pinned scenario sits on it
  if (s.pinned) {
    const w = s.pinned.scenario.wear, y = wearSensitivity(w)
    series.push({ name: 'Reference', color: 'var(--text)', dash: true, faint: true, points: [[0, y], [w, y], [w, 0]] })
  }
  return {
    title: 'Ageing scenario', badge: 'estimated', series,
    x: { label: 'Hypothetical wear', unit: '%', min: 0, max: 100 },
    y: { label: 'Sensitivity', unit: '%', min: 0, max: 100 },
    markers: [{ x: wear, y: wearSensitivity(wear), label: `Wear ${wear}%` }],
  }
}
