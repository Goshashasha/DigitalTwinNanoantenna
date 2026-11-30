// Gap × wavelength heat map of the enhancement or of the CEP-sensitive current. Wavelength runs along x, gap
// along y (small at the bottom).
import { MEASURABLE } from '../physics/emission'
import { computeProxy } from '../physics/proxy'
import { RANGES, type Design, type Scenario } from '../physics/types'
import { sequential, SEQUENTIAL } from '../scene/colormap'
import { simulate, type Store } from '../state'
import { h, PROVENANCE, setText, type View } from '../ui/dom'
import { formatCurrent } from '../ui/format'
import { niceTicks, prepare } from './plot'

const axis = (from: number, count: number, step: number) => Array.from({ length: count }, (_, i) => from + i * step)
const GAPS = axis(RANGES.gap.min, 58, 1)
const LAMBDAS = axis(RANGES.lambda.min, 56, 20)
// a current costs one pulse integration per cell: half the resolution on each axis
const CURRENT_GAPS = axis(RANGES.gap.min, 29, 2)
const CURRENT_LAMBDAS = axis(RANGES.lambda.min, 28, 40)
const FLOOR = MEASURABLE // where the colour scale of the current starts
const BELOW = [74, 74, 74] as const // grey, outside the blue ramp
const SLICE_MS = 8 // leaves room for the last cell and the redraw within 12 ms

export function mapGrid(d: Design, s: Scenario): { gaps: number[]; lambdas: number[]; values: Float32Array; max: number } {
  const values = new Float32Array(GAPS.length * LAMBDAS.length)
  let max = 1
  GAPS.forEach((gap, g) => LAMBDAS.forEach((lambda, l) => {
    const value = computeProxy({ ...d, gap, lambda }, s).enhancement
    values[g * LAMBDAS.length + l] = value
    max = Math.max(max, value)
  }))
  return { gaps: GAPS, lambdas: LAMBDAS, values, max }
}

/** The CEP-sensitive current of every cell, computed a slice at a time. Cells not reached yet are NaN. */
export function currentJob(d: Design, s: Scenario) {
  const gaps = CURRENT_GAPS, lambdas = CURRENT_LAMBDAS
  const values = new Float64Array(gaps.length * lambdas.length).fill(Number.NaN)
  const job = {
    gaps, lambdas, values, done: 0, max: 0,
    /** Computes cells until the budget is spent, at least one. True when all are done. */
    run(budgetMs: number): boolean {
      const start = performance.now()
      while (job.done < values.length) {
        const gap = gaps[Math.floor(job.done / lambdas.length)]!, lambda = lambdas[job.done % lambdas.length]!
        const value = computeProxy({ ...d, gap, lambda }, s).emissionSummary.cepAmplitude
        values[job.done++] = value
        job.max = Math.max(job.max, value)
        if (performance.now() - start >= budgetMs) break
      }
      return job.done === values.length
    },
  }
  return job
}

/** Position 0..1 of a current on the logarithmic scale from 1 aA to max, null below 1 aA. */
export const logUnit = (value: number, max: number) =>
  value >= FLOOR ? (max > FLOOR ? Math.min(1, Math.log10(value / FLOOR) / Math.log10(max / FLOOR)) : 1) : null

export type Quantity = 'enhancement' | 'current'
let quantity: Quantity = 'enhancement' // kept while the tabs change

const index = (fraction: number, count: number) => Math.min(count - 1, Math.max(0, Math.floor(fraction * count)))
/** Cell under fractions 0..1 of the map: fx along wavelength, fy upward along gap. */
export const cellAt = (fx: number, fy: number, grid = { gaps: GAPS, lambdas: LAMBDAS }) =>
  ({ gap: grid.gaps[index(fy, grid.gaps.length)]!, lambda: grid.lambdas[index(fx, grid.lambdas.length)]! })

const MARGIN = { left: 52, right: 14, top: 44, bottom: 32 }

export function mapView(store: Store, say: (text: string) => void): View {
  const canvas = h('canvas', { tabIndex: 0, role: 'img', title: 'Pick a design to simulate it' }) as HTMLCanvasElement
  const select = h('select', { id: 'map-quantity' },
    h('option', { value: 'enhancement' }, 'Enhancement'), h('option', { value: 'current' }, 'CEP-sensitive current')) as HTMLSelectElement
  select.value = quantity
  const progress = h('span', { className: 'note map-progress' })
  const plot = h('div', { className: 'plot map' }, canvas)
  const el = h('div', { className: 'map-view' },
    h('div', { className: 'map-bar' }, h('label', { for: 'map-quantity' }, 'Map quantity'), select, progress), plot)
  const cells = document.createElement('canvas')
  let key = ''
  let grid: { gaps: number[]; lambdas: number[]; values: ArrayLike<number>; max: number }
  let job: ReturnType<typeof currentJob> | undefined
  let timer = 0
  let cursor: { gap: number; lambda: number } | undefined

  const spacing = () => ({ gap: grid.gaps[1]! - grid.gaps[0]!, lambda: grid.lambdas[1]! - grid.lambdas[0]! })

  const paint = () => {
    cells.width = grid.lambdas.length
    cells.height = grid.gaps.length
    const ctx = cells.getContext('2d')!
    const image = ctx.createImageData(cells.width, cells.height)
    for (let g = 0; g < cells.height; g++)
      for (let l = 0; l < cells.width; l++) {
        const value = grid.values[g * cells.width + l]!
        if (Number.isNaN(value)) continue // not computed yet: stays transparent
        const unit = job ? logUnit(value, grid.max) : (value - 1) / (grid.max - 1 || 1)
        const color = unit === null ? BELOW : sequential(unit)
        image.data.set([...color, 255], ((cells.height - 1 - g) * cells.width + l) * 4)
      }
    ctx.putImageData(image, 0, 0)
  }
  const slice = () => {
    if (!canvas.isConnected) { key = ''; return }
    const finished = job!.run(SLICE_MS)
    paint()
    draw()
    if (!finished) timer = window.setTimeout(slice, 0)
  }
  /** Starts again whenever something the cells depend on has changed. */
  const compute = () => {
    const { design, scenario } = store.get()
    const { gap: _gap, lambda: _lambda, ...rest } = design
    const next = JSON.stringify([quantity, rest, scenario.wear])
    if (next === key) return
    key = next
    clearTimeout(timer)
    if (quantity === 'current') {
      grid = job = currentJob(design, scenario)
      timer = window.setTimeout(slice, 0)
    } else {
      job = undefined
      grid = mapGrid(design, scenario)
    }
    paint()
  }
  const describe = (gap: number, lambda: number) => {
    const { design, scenario } = store.get()
    const r = computeProxy({ ...design, gap, lambda }, scenario)
    const value = quantity === 'current'
      ? `CEP-sensitive current ${formatCurrent(r.emissionSummary.cepAmplitude)}`
      : `enhancement ${r.enhancement.toFixed(1)}×`
    return `Gap ${gap} nm, wavelength ${lambda} nm: ${value}`
  }

  const draw = () => {
    const { design, pinned } = store.get()
    const { ctx, width, height, color, family } = prepare(canvas)
    const left = MARGIN.left, top = MARGIN.top
    const w = Math.max(1, width - left - MARGIN.right), hgt = Math.max(1, height - top - MARGIN.bottom)
    const { gaps, lambdas } = grid
    const cellW = w / lambdas.length, cellH = hgt / gaps.length
    // centre of the cell that holds a value
    const px = (lambda: number) => left + ((lambda - lambdas[0]!) / spacing().lambda + 0.5) * cellW
    const py = (gap: number) => top + hgt - ((gap - gaps[0]!) / spacing().gap + 0.5) * cellH
    const text = (value: string, x: number, y: number, token = 'var(--text-2)', align: CanvasTextAlign = 'left') => {
      ctx.fillStyle = color(token); ctx.textAlign = align; ctx.fillText(value, x, y)
    }
    const ramp = (from: number) => {
      const fill = ctx.createLinearGradient(from, 0, from + 140, 0)
      SEQUENTIAL.forEach((s, i) => fill.addColorStop(i / (SEQUENTIAL.length - 1), `rgb(${s.join(',')})`))
      ctx.fillStyle = fill
      ctx.fillRect(from, 24, 140, 9)
    }
    const computing = !!job && job.done < job.values.length
    const allBelow = !!job && !computing && grid.max < FLOOR
    setText(progress, computing ? `Computing ${job!.done} of ${job!.values.length} cells` : '')

    ctx.imageSmoothingEnabled = false
    ctx.drawImage(cells, left, top, w, hgt)
    ctx.font = `700 12px ${family}`
    text('Design map', 8, 15, 'var(--text)')
    ctx.font = `11px ${family}`
    text(PROVENANCE.estimated, width - 8, 15, 'var(--text-2)', 'right')
    // legend
    if (job) {
      ctx.fillStyle = `rgb(${BELOW.join(',')})`
      ctx.fillRect(left, 24, 14, 9)
      text('below 1 aA', left + 19, 32)
      if (grid.max >= FLOOR) {
        text('1 aA', left + 118, 32, 'var(--text-2)', 'right')
        ramp(left + 124)
        text(`${formatCurrent(grid.max)}, log scale`, left + 270, 32)
      }
    } else {
      text('Enhancement 1×', left + 74, 32, 'var(--text-2)', 'right')
      ramp(left + 80)
      text(`${grid.max.toFixed(1)}×`, left + 226, 32)
    }

    for (const t of niceTicks(lambdas[0]!, lambdas.at(-1)!, Math.max(2, Math.round(w / 90)))) text(String(t), px(t), top + hgt + 14, 'var(--text-2)', 'center')
    for (const t of niceTicks(gaps[0]!, gaps.at(-1)!, Math.max(2, Math.round(hgt / 36)))) text(String(t), left - 6, py(t) + 4, 'var(--text-2)', 'right')
    text('Wavelength (nm)', left + w / 2, height - 5, 'var(--text-2)', 'center')
    ctx.save(); ctx.translate(11, top + hgt / 2); ctx.rotate(-Math.PI / 2); text('Gap (nm)', 0, 0, 'var(--text-2)', 'center'); ctx.restore()
    if (allBelow) text('Every cell is below 1 aA: no measurable phase signal at these settings.', left + w / 2, top + hgt / 2, 'var(--text)', 'center')

    const ring = (gap: number, lambda: number, label: string, faint: boolean) => {
      const x = px(lambda), y = py(gap)
      ctx.globalAlpha = faint ? 0.65 : 1
      for (const [stroke, size] of [['#000000', 5], ['#ffffff', 2]] as const) {
        ctx.beginPath(); ctx.arc(x, y, 7, 0, 7); ctx.strokeStyle = stroke; ctx.lineWidth = size
        ctx.setLineDash(faint ? [3, 3] : []); ctx.stroke()
      }
      ctx.setLineDash([])
      const flip = x > left + w * 0.7
      const at = flip ? x - 12 : x + 12
      const baseline = Math.max(top + 12, y - 8)
      const wide = ctx.measureText(label).width
      ctx.fillStyle = 'rgba(30, 30, 30, 0.85)'
      ctx.fillRect(flip ? at - wide - 3 : at - 3, baseline - 11, wide + 6, 15)
      text(label, at, baseline, 'var(--text)', flip ? 'right' : 'left')
      ctx.globalAlpha = 1
    }
    if (pinned) ring(pinned.design.gap, pinned.design.lambda, 'Reference', true)
    ring(design.gap, design.lambda, `Design ${design.gap} nm, ${design.lambda} nm`, false)
    if (cursor) {
      ctx.strokeStyle = color('var(--focus)'); ctx.lineWidth = 2
      ctx.strokeRect(px(cursor.lambda) - cellW / 2 - 1, py(cursor.gap) - cellH / 2 - 1, cellW + 2, cellH + 2)
    }
    const scale = !job ? `field enhancement against wavelength and gap, estimated, up to ${grid.max.toFixed(1)}×.`
      : `CEP-sensitive current against wavelength and gap, estimated, logarithmic scale${
        computing ? ', computing.' : allBelow ? '. Every cell is below 1 aA.' : `, up to ${formatCurrent(grid.max)}.`}`
    canvas.setAttribute('aria-label',
      `Design map of the ${scale} Design: ${describe(design.gap, design.lambda)}. Arrow keys move, Enter chooses.`)
  }
  const update = () => {
    if (!canvas.isConnected) return
    compute()
    draw()
  }

  const show = (next: typeof cursor) => { cursor = next; update(); say(next ? describe(next.gap, next.lambda) : '') }
  const choose = (cell: { gap: number; lambda: number }) => { store.set({ design: { ...store.get().design, ...cell } }); simulate(store) }
  /** The cell under the pointer, none over the title, the legend or the axes. */
  const under = (e: MouseEvent) => {
    const fx = (e.offsetX - MARGIN.left) / Math.max(1, canvas.clientWidth - MARGIN.left - MARGIN.right)
    const fy = 1 - (e.offsetY - MARGIN.top) / Math.max(1, canvas.clientHeight - MARGIN.top - MARGIN.bottom)
    return fx >= 0 && fx <= 1 && fy >= 0 && fy <= 1 ? cellAt(fx, fy, grid) : undefined
  }
  const nearest = () => {
    const { design } = store.get()
    const closest = (list: number[], v: number, step: number) => list[Math.min(list.length - 1, Math.max(0, Math.round((v - list[0]!) / step)))]!
    return { gap: closest(grid.gaps, design.gap, spacing().gap), lambda: closest(grid.lambdas, design.lambda, spacing().lambda) }
  }

  select.addEventListener('change', () => {
    quantity = select.value as Quantity
    show(undefined)
  })
  canvas.addEventListener('pointermove', (e) => show(under(e)))
  canvas.addEventListener('pointerleave', () => show(undefined))
  canvas.addEventListener('click', (e) => { const cell = under(e); if (cell) choose(cell) })
  canvas.addEventListener('focus', () => show(cursor ?? nearest()))
  canvas.addEventListener('blur', () => show(undefined))
  canvas.addEventListener('keydown', (e) => {
    const move: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }
    const at = cursor ?? nearest()
    if (e.key === 'Enter') { e.preventDefault(); return choose(at) }
    if (e.key === 'Escape') return show(undefined)
    const step = move[e.key]
    if (!step) return
    e.preventDefault()
    const clamp = (v: number, list: number[]) => Math.min(list.at(-1)!, Math.max(list[0]!, v))
    show({ gap: clamp(at.gap + step[1] * spacing().gap, grid.gaps), lambda: clamp(at.lambda + step[0] * spacing().lambda, grid.lambdas) })
  })
  new ResizeObserver(update).observe(plot)
  return { el, update }
}
