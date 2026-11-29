import type { PhysicsResult } from '../physics/types'
import { activeResult, pinnedResult, type AppState } from '../state'
import type { PlotSpec, Series } from './plot'

const TIMES = Array.from({ length: 301 }, (_, i) => (i - 150) / 10)
const sample = (fn: (t: number) => number): [number, number][] => TIMES.map((t) => [t, fn(t)])
const peak = (series: Series[]) => Math.max(...series.flatMap((s) => s.points.map(([, y]) => Math.abs(y))))
const signed = (r: PhysicsResult) => (t: number) => { const e = r.emission(t); return e.forward - e.reverse }

export function spec(s: AppState): [PlotSpec, PlotSpec] {
  const r = activeResult(s)
  const pinned = pinnedResult(s)
  const x = { label: 'Time', unit: 'fs', min: -15, max: 15 }
  const waves: Series[] = [
    { name: 'Incident', color: 'var(--text-2)', points: sample(r.incidentWaveform) },
    { name: 'Local', color: 'var(--predicted)', dash: true, points: sample(r.localWaveform) },
  ]
  const emission: Series[] = [
    { name: 'Forward', color: 'var(--predicted)', dash: true, points: sample((t) => r.emission(t).forward) },
    { name: 'Reverse', color: 'var(--text)', dash: true, points: sample((t) => -r.emission(t).reverse) },
  ]
  if (pinned) {
    waves.push({ name: 'Reference local', color: 'var(--predicted)', dash: true, faint: true, points: sample(pinned.localWaveform) })
    emission.push({ name: 'Reference', color: 'var(--text-2)', dash: true, faint: true, points: sample(signed(pinned)) })
  }
  const high = Math.max(1.2, 1.15 * peak(waves))
  // emission spans many decades: scale to the data, with a floor so the axis never collapses
  const emitted = Math.max(0.01, 1.15 * peak(emission))
  return [
    { title: 'Waveform', x, y: { label: 'Field', unit: 'norm.', min: -high, max: high }, series: waves, cursorX: s.timeFs, badge: r.provenance.field },
    { title: 'Emission', x, y: { label: 'Emission', unit: 'norm.', min: -emitted, max: emitted }, series: emission, cursorX: s.timeFs, badge: r.provenance.current },
  ]
}
