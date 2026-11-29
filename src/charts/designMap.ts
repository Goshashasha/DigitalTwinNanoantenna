// Gap × wavelength heat map of the enhancement. Wavelength runs along x, gap along y (small at the bottom).
import { computeProxy } from '../physics/proxy'
import { RANGES, type Design, type Scenario } from '../physics/types'
import { sequential, SEQUENTIAL } from '../scene/colormap'
import type { Store } from '../state'
import { h, PROVENANCE, type View } from '../ui/dom'
import { niceTicks, prepare } from './plot'

const axis = (from: number, count: number, step: number) => Array.from({ length: count }, (_, i) => from + i * step)
const GAPS = axis(RANGES.gap.min, 58, 1)
const LAMBDAS = axis(RANGES.lambda.min, 56, 20)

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

const index = (fraction: number, count: number) => Math.min(count - 1, Math.max(0, Math.floor(fraction * count)))
/** Cell under fractions 0..1 of the map: fx along wavelength, fy upward along gap. */
export const cellAt = (fx: number, fy: number) => ({ gap: GAPS[index(fy, GAPS.length)]!, lambda: LAMBDAS[index(fx, LAMBDAS.length)]! })

const MARGIN = { left: 52, right: 14, top: 44, bottom: 32 }

export function mapView(store: Store, say: (text: string) => void): View {
  const canvas = h('canvas', { tabIndex: 0, role: 'img' }) as HTMLCanvasElement
  const el = h('div', { className: 'plot map' }, canvas)
  const cells = document.createElement('canvas')
  cells.width = LAMBDAS.length
  cells.height = GAPS.length
  let key = ''
  let grid: ReturnType<typeof mapGrid>
  let cursor: { gap: number; lambda: number } | undefined

  const compute = () => {
    const { design, scenario } = store.get()
    const { gap: _gap, lambda: _lambda, ...rest } = design
    const next = JSON.stringify([rest, scenario.wear])
    if (next === key) return
    key = next
    grid = mapGrid(design, scenario)
    const ctx = cells.getContext('2d')!
    const image = ctx.createImageData(cells.width, cells.height)
    for (let g = 0; g < GAPS.length; g++)
      for (let l = 0; l < LAMBDAS.length; l++) {
        const color = sequential((grid.values[g * LAMBDAS.length + l]! - 1) / (grid.max - 1 || 1))
        image.data.set([...color, 255], ((GAPS.length - 1 - g) * LAMBDAS.length + l) * 4)
      }
    ctx.putImageData(image, 0, 0)
  }
  const enhancementAt = (gap: number, lambda: number) => {
    const { design, scenario } = store.get()
    return computeProxy({ ...design, gap, lambda }, scenario).enhancement
  }
  const describe = (gap: number, lambda: number) => `Gap ${gap} nm, wavelength ${lambda} nm: enhancement ${enhancementAt(gap, lambda).toFixed(1)}×`

  const update = () => {
    if (!canvas.isConnected) return
    compute()
    const { design, pinned } = store.get()
    const { ctx, width, height, color, family } = prepare(canvas)
    const left = MARGIN.left, top = MARGIN.top
    const w = Math.max(1, width - left - MARGIN.right), hgt = Math.max(1, height - top - MARGIN.bottom)
    const cellW = w / LAMBDAS.length, cellH = hgt / GAPS.length
    // centre of the cell that holds a value
    const px = (lambda: number) => left + (((lambda - LAMBDAS[0]!) / 20) + 0.5) * cellW
    const py = (gap: number) => top + hgt - (gap - GAPS[0]! + 0.5) * cellH
    const text = (value: string, x: number, y: number, token = 'var(--text-2)', align: CanvasTextAlign = 'left') => {
      ctx.fillStyle = color(token); ctx.textAlign = align; ctx.fillText(value, x, y)
    }

    ctx.imageSmoothingEnabled = false
    ctx.drawImage(cells, left, top, w, hgt)
    ctx.font = `700 12px ${family}`
    text('Design map', 8, 15, 'var(--text)')
    ctx.font = `11px ${family}`
    text(PROVENANCE.estimated, width - 8, 15, 'var(--text-2)', 'right')
    // legend
    const ramp = ctx.createLinearGradient(left + 80, 0, left + 220, 0)
    SEQUENTIAL.forEach((s, i) => ramp.addColorStop(i / (SEQUENTIAL.length - 1), `rgb(${s.join(',')})`))
    text('Enhancement 1×', left + 74, 32, 'var(--text-2)', 'right')
    ctx.fillStyle = ramp
    ctx.fillRect(left + 80, 24, 140, 9)
    text(`${grid.max.toFixed(1)}×`, left + 226, 32)

    for (const t of niceTicks(LAMBDAS[0]!, LAMBDAS.at(-1)!, Math.max(2, Math.round(w / 90)))) text(String(t), px(t), top + hgt + 14, 'var(--text-2)', 'center')
    for (const t of niceTicks(GAPS[0]!, GAPS.at(-1)!, Math.max(2, Math.round(hgt / 36)))) text(String(t), left - 6, py(t) + 4, 'var(--text-2)', 'right')
    text('Wavelength (nm)', left + w / 2, height - 5, 'var(--text-2)', 'center')
    ctx.save(); ctx.translate(11, top + hgt / 2); ctx.rotate(-Math.PI / 2); text('Gap (nm)', 0, 0, 'var(--text-2)', 'center'); ctx.restore()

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
    canvas.setAttribute('aria-label',
      `Design map of the field enhancement against wavelength and gap, estimated, up to ${grid.max.toFixed(1)}×. Design: ${describe(design.gap, design.lambda)}. Arrow keys move, Enter chooses.`)
  }

  const show = (next: typeof cursor) => { cursor = next; update(); say(next ? describe(next.gap, next.lambda) : '') }
  const choose = (cell: { gap: number; lambda: number }) => store.set({ design: { ...store.get().design, ...cell } })
  /** The cell under the pointer, none over the title, the legend or the axes. */
  const under = (e: MouseEvent) => {
    const fx = (e.offsetX - MARGIN.left) / Math.max(1, canvas.clientWidth - MARGIN.left - MARGIN.right)
    const fy = 1 - (e.offsetY - MARGIN.top) / Math.max(1, canvas.clientHeight - MARGIN.top - MARGIN.bottom)
    return fx >= 0 && fx <= 1 && fy >= 0 && fy <= 1 ? cellAt(fx, fy) : undefined
  }
  const nearest = () => {
    const { design } = store.get()
    return { gap: Math.round(design.gap), lambda: LAMBDAS[index((design.lambda - LAMBDAS[0]! + 10) / 1120, LAMBDAS.length)]! }
  }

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
    show({ gap: clamp(at.gap + step[1], GAPS), lambda: clamp(at.lambda + step[0] * 20, LAMBDAS) })
  })
  new ResizeObserver(update).observe(el)
  return { el, update }
}
