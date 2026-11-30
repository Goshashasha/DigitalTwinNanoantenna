// One small line-chart drawer shared by every chart. Specs are plain data; colours are CSS tokens.
import type { PhysicsResult, Provenance } from '../physics/types'
import { PROVENANCE } from '../ui/dom'
import { formatNumber } from '../ui/format'

export interface Axis { label: string; unit: string; min: number; max: number; integer?: boolean; format?: (v: number) => string }
export interface Series { name: string; color: string; dash?: boolean; faint?: boolean; points: [number, number][] }
export interface PlotSpec {
  title: string; x: Axis; y: Axis; series: Series[]; markers?: { x: number; y: number; label: string }[]
  bands?: { from: number; to: number; label: string }[]; hLines?: { y: number; label: string; color: string }[]
  fillBetween?: [number, number]; cursorX?: number; message?: string; badge: Provenance
}

// the same left margin everywhere keeps stacked time axes aligned; it holds "below 1 aA"
const MARGIN = { left: 76, right: 14, top: 26, bottom: 32 }
/** Opacity of the pinned reference: lighter than the design, still 3:1 on the panel. */
export const FAINT = 0.7
// a reference prediction is dotted, the current one dashed, measurements solid
const pattern = (s: Series) => (!s.dash ? [] : s.faint ? [2, 3] : [6, 4])

export function niceTicks(min: number, max: number, n: number): number[] {
  if (!(max > min)) max = min + 1
  const raw = (max - min) / Math.max(1, n)
  const power = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 5, 10].map((m) => m * power).find((s) => s >= raw * (1 - 1e-9))!
  const ticks: number[] = []
  for (let k = Math.ceil(min / step - 1e-9); k * step <= max + step * 1e-9; k++) ticks.push(Number((k * step).toPrecision(12)) + 0)
  return ticks
}

/** At least three ticks. A short or narrow plot would keep only its zero line: finer steps until it is graduated. */
export function valueTicks(min: number, max: number, n: number): number[] {
  let ticks = niceTicks(min, max, n)
  while (ticks.length < 3 && n < 20) ticks = niceTicks(min, max, ++n)
  return ticks
}

export const axisTicks = (axis: Axis, n: number) => valueTicks(axis.min, axis.max, n).filter((v) => !axis.integer || Number.isInteger(v))

export function readout(spec: PlotSpec, x: number): { name: string; value: number }[] {
  return spec.series.flatMap(({ name, points }) => {
    for (let i = 0; i < points.length; i++) {
      const [x1, y1] = points[i]!
      if (x1 === x) return [{ name, value: y1 }]
      const next = points[i + 1]
      if (next && (x - x1) * (x - next[0]) < 0) return [{ name, value: y1 + ((next[1] - y1) * (x - x1)) / (next[0] - x1) }]
    }
    return []
  })
}

/** The name of the pinned series. One of another provenance than the design says so: they are not to be compared. */
export const referenceName = (name: string, design: PhysicsResult, pinned: PhysicsResult, of = '') =>
  pinned.provenance.field === design.provenance.field ? name : `${name}, ${pinned.provenance.field}${of}`

/** Data x under a horizontal pixel position of a canvas of this width. */
export const dataX = (spec: PlotSpec, width: number, px: number) =>
  spec.x.min + ((px - MARGIN.left) / Math.max(1, width - MARGIN.left - MARGIN.right)) * (spec.x.max - spec.x.min)

/** Default tick and readout text. Rounding noise reads as 0, so currents bring their own format. */
export const format = (v: number) => (Math.abs(v) < 1e-12 ? '0' : formatNumber(v))
export const show = (axis: Axis, v: number) => (axis.format ?? format)(v)

/** Sizes the backing store to the displayed size and returns a context in CSS pixels. */
export function prepare(c: HTMLCanvasElement) {
  const width = Math.max(1, c.clientWidth), height = Math.max(1, c.clientHeight)
  const ratio = Math.min(window.devicePixelRatio || 1, 2)
  c.width = Math.round(width * ratio)
  c.height = Math.round(height * ratio)
  const ctx = c.getContext('2d')!
  ctx.scale(ratio, ratio)
  const css = getComputedStyle(c)
  const color = (token: string) => (token.startsWith('var(') ? css.getPropertyValue(token.slice(4, -1)).trim() : token)
  ctx.font = `11px ${css.fontFamily}`
  return { ctx, width, height, color, family: css.fontFamily }
}

export function drawPlot(c: HTMLCanvasElement, spec: PlotSpec, hoverX?: number): void {
  const { ctx, width, height, color, family } = prepare(c)
  const left = MARGIN.left, top = MARGIN.top
  const w = Math.max(1, width - left - MARGIN.right), h = Math.max(1, height - top - MARGIN.bottom)
  const px = (x: number) => left + ((x - spec.x.min) / (spec.x.max - spec.x.min)) * w
  const py = (y: number) => top + h - ((y - spec.y.min) / (spec.y.max - spec.y.min)) * h
  const text = (value: string, x: number, y: number, token = 'var(--text-2)', align: CanvasTextAlign = 'left') => {
    ctx.fillStyle = color(token); ctx.textAlign = align; ctx.fillText(value, x, y)
  }
  const line = (x1: number, y1: number, x2: number, y2: number, token: string, dash: number[] = [], size = 1) => {
    ctx.strokeStyle = color(token); ctx.lineWidth = size; ctx.setLineDash(dash)
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); ctx.setLineDash([])
  }

  // title, legend, provenance
  ctx.font = `700 12px ${family}`
  text(spec.title, 8, 15, 'var(--text)')
  let x = 8 + ctx.measureText(spec.title).width + 16
  ctx.font = `11px ${family}`
  for (const s of spec.series) {
    ctx.globalAlpha = s.faint ? FAINT : 1
    line(x, 11, x + 18, 11, s.color, pattern(s), 2)
    ctx.globalAlpha = 1
    text(s.name, x + 23, 15, 'var(--text)')
    x += 23 + ctx.measureText(s.name).width + 14
  }
  text(PROVENANCE[spec.badge], width - 8, 15, 'var(--text-2)', 'right')

  let above = ''
  for (const t of valueTicks(spec.y.min, spec.y.max, Math.max(2, Math.round(h / 36)))) {
    line(left, py(t), left + w, py(t), 'var(--line)')
    const value = show(spec.y, t)
    if (value !== above) text(value, left - 6, py(t) + 4, 'var(--text-2)', 'right') // "below 1 aA" is not repeated
    above = value
  }
  for (const t of axisTicks(spec.x, Math.max(2, Math.round(w / 90)))) {
    line(px(t), top, px(t), top + h, 'var(--line)')
    text(show(spec.x, t), px(t), top + h + 14, 'var(--text-2)', 'center')
  }
  const label = (axis: Axis) => (axis.unit ? `${axis.label} (${axis.unit})` : axis.label)
  text(label(spec.x), left + w / 2, height - 5, 'var(--text-2)', 'center')
  // a label longer than the axis would run over the title: the unit alone then fits
  const yText = ctx.measureText(label(spec.y)).width <= h + 12 ? label(spec.y) : spec.y.unit
  ctx.save(); ctx.translate(11, top + h / 2); ctx.rotate(-Math.PI / 2); text(yText, 0, 0, 'var(--text-2)', 'center'); ctx.restore()

  ctx.save()
  ctx.beginPath(); ctx.rect(left, top - 4, w, h + 8); ctx.clip()
  for (const band of spec.bands ?? []) {
    ctx.fillStyle = color('var(--text)'); ctx.globalAlpha = 0.09
    ctx.fillRect(px(band.from), top, px(band.to) - px(band.from), h)
    ctx.globalAlpha = 1
    text(band.label, Math.max(left + 4, px(band.from) + 4), top + h - 5)
  }
  if (spec.fillBetween) {
    const [a, b] = spec.fillBetween.map((i) => spec.series[i]?.points ?? [])
    if (a!.length && b!.length) {
      ctx.fillStyle = color(spec.series[spec.fillBetween[1]]!.color); ctx.globalAlpha = 0.25
      ctx.beginPath()
      a!.forEach(([t, v], i) => (i ? ctx.lineTo(px(t), py(v)) : ctx.moveTo(px(t), py(v))))
      for (let i = b!.length - 1; i >= 0; i--) ctx.lineTo(px(b![i]![0]), py(b![i]![1]))
      ctx.fill(); ctx.globalAlpha = 1
    }
  }
  for (const l of spec.hLines ?? []) {
    line(left, py(l.y), left + w, py(l.y), l.color, [2, 3], 2)
    text(l.label, left + w - 4, py(l.y) - 4, 'var(--text)', 'right')
  }
  // dashed (predicted) goes on top so that it stays visible where the curves coincide
  for (const s of [...spec.series].sort((a, b) => Number(!!a.dash) - Number(!!b.dash))) {
    ctx.globalAlpha = s.faint ? FAINT : 1
    ctx.strokeStyle = color(s.color); ctx.lineWidth = 2; ctx.setLineDash(pattern(s))
    ctx.beginPath()
    s.points.forEach(([t, v], i) => (i ? ctx.lineTo(px(t), py(v)) : ctx.moveTo(px(t), py(v))))
    ctx.stroke(); ctx.setLineDash([])
    if (s.points.length < 40 && !s.faint) {
      ctx.fillStyle = color(s.color)
      for (const [t, v] of s.points) { ctx.beginPath(); ctx.arc(px(t), py(v), 4, 0, 7); ctx.fill() }
    }
    ctx.globalAlpha = 1
  }
  if (spec.cursorX !== undefined) line(px(spec.cursorX), top, px(spec.cursorX), top + h, 'var(--text)')
  for (const m of spec.markers ?? []) {
    ctx.beginPath(); ctx.arc(px(m.x), py(m.y), 5, 0, 7)
    ctx.fillStyle = color('var(--text)'); ctx.fill()
    ctx.strokeStyle = color('var(--panel)'); ctx.lineWidth = 2; ctx.stroke()
    const flip = px(m.x) > left + w * 0.7
    const at = px(m.x) + (flip ? -8 : 8), base = Math.max(top + 10, py(m.y) - 9), size = ctx.measureText(m.label).width
    ctx.fillStyle = color('var(--panel)'); ctx.globalAlpha = 0.85 // readable over the curve
    ctx.fillRect(flip ? at - size - 2 : at - 2, base - 11, size + 4, 15)
    ctx.globalAlpha = 1
    text(m.label, at, base, 'var(--text)', flip ? 'right' : 'left')
  }
  if (hoverX !== undefined) {
    line(px(hoverX), top, px(hoverX), top + h, 'var(--focus)', [3, 3])
    for (const { name, value } of readout(spec, hoverX)) {
      const s = spec.series.find((v) => v.name === name)!
      ctx.beginPath(); ctx.arc(px(hoverX), py(value), 4, 0, 7); ctx.fillStyle = color(s.color); ctx.fill()
    }
  }
  ctx.restore()
  if (spec.message) {
    ctx.font = `700 12px ${family}`
    const size = ctx.measureText(spec.message).width
    ctx.fillStyle = color('var(--raised)')
    ctx.fillRect(left + w / 2 - size / 2 - 8, top + 6, size + 16, 20)
    text(spec.message, left + w / 2, top + 20, 'var(--text)', 'center')
  }
}
