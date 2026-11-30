import type { PhysicsResult } from '../physics/types'
import { activeResult, pinnedResult, type AppState } from '../state'
import { formatNumber } from '../ui/format'
import { referenceName, type PlotSpec, type Series } from './plot'

const TIMES = Array.from({ length: 301 }, (_, i) => (i - 150) / 10)
const sample = (fn: (t: number) => number): [number, number][] => TIMES.map((t) => [t, fn(t)])
/** Half height of a symmetric axis: 15 % above the data, 1 when there is none. */
const headroom = (series: Series[]) => 1.15 * Math.max(...series.flatMap((s) => s.points.map(([, y]) => Math.abs(y)))) || 1
const signed = (r: PhysicsResult) => (t: number) => { const e = r.emission(t); return e.forward - e.reverse }

export function spec(s: AppState): [PlotSpec, PlotSpec] {
  const r = activeResult(s)
  const pinned = pinnedResult(s)
  const x = { label: 'Time', unit: 'fs', min: -15, max: 15 }
  const waves: Series[] = [
    { name: 'Incident (light alone)', color: 'var(--text-2)', points: sample(r.incidentWaveform) },
    { name: 'Local (in the gap)', color: 'var(--predicted)', dash: true, points: sample(r.localWaveform) },
  ]
  const emission: Series[] = [
    { name: 'Forward', color: 'var(--predicted)', dash: true, points: sample((t) => r.emission(t).forward) },
    { name: 'Reverse direction', color: 'var(--text)', dash: true, points: sample((t) => -r.emission(t).reverse) },
  ]
  if (pinned) {
    waves.push({ name: referenceName('Reference local', r, pinned), color: 'var(--predicted)', dash: true, faint: true, points: sample(pinned.localWaveform) })
    emission.push({ name: referenceName('Reference', r, pinned, ' field'), color: 'var(--text-2)', dash: true, faint: true, points: sample(signed(pinned)) })
  }
  // emission spans many decades: both axes follow the data, without a floor
  const high = headroom(waves), emitted = headroom(emission)
  return [
    { title: 'Waveform', x, y: { label: 'Field', unit: r.units.field, min: -high, max: high }, series: waves, cursorX: s.timeFs, badge: r.provenance.field },
    { title: 'Emission', x, y: { label: 'Emission', unit: r.units.emission, min: -emitted, max: emitted, format: formatNumber }, series: emission, cursorX: s.timeFs, badge: r.provenance.current },
  ]
}
