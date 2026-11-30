import { laserShare, sharePercent } from '../physics/share'
import { RANGES, type PhysicsResult } from '../physics/types'
import { activeResult, pinnedResult, type AppState } from '../state'
import { referenceName, type PlotSpec, type Series } from './plot'

const { min, max } = RANGES.lambda
const points = (r: PhysicsResult) =>
  Array.from({ length: (max - min) / 5 + 1 }, (_, i): [number, number] => [min + 5 * i, r.spectrum(min + 5 * i)])

/** Spectral width of a Gaussian transform-limited pulse, nm. */
export const bandwidth = (lambda: number, duration: number) => (0.441 * lambda ** 2) / (299.792458 * duration)

export function spec(s: AppState): PlotSpec {
  const r = activeResult(s)
  const pinned = pinnedResult(s)
  const series: Series[] = [{ name: 'Enhancement', color: 'var(--predicted)', dash: true, points: points(r) }]
  if (pinned) series.push({ name: referenceName('Reference', r, pinned), color: 'var(--predicted)', dash: true, faint: true, points: points(pinned) })
  const high = Math.max(30, 1.1 * Math.max(...series.flatMap((v) => v.points.map(([, y]) => y))))
  const { lambda, duration } = s.design
  const share = laserShare(r, lambda)
  const width = bandwidth(lambda, duration)
  return {
    title: 'Spectrum', badge: r.provenance.spectrum, series,
    x: { label: 'Wavelength', unit: 'nm', min, max },
    y: { label: 'Enhancement', unit: '×', min: 0, max: high },
    hLines: share === null ? [] : [{ y: r.spectrum(r.resonance), label: 'Best response', color: 'var(--gold)' }],
    bands: [{ from: lambda - width / 2, to: lambda + width / 2, label: 'Laser spectrum' }],
    markers: [{ x: lambda, y: r.enhancement, label: `Laser ${lambda} nm${share === null ? '' : `, ${sharePercent(share)} % of best`}` }],
  }
}
