// Chart tabs, comparison button, hover and keyboard readout.
import type { AppState, ExpChart, ModelChart, Store } from '../state'
import { h, PROVENANCE, setText, type View } from '../ui/dom'
import { spec as ageing } from './ageing'
import { CAPTION, literature, spec as cep } from './cep'
import { mapView } from './designMap'
import { dialText, drawDial } from './dial'
import { MARKS, spec as history, timeline } from './history'
import { spec as live } from './live'
import { dataX, drawPlot, readout, show as valueText, type PlotSpec } from './plot'
import { spec as pulse } from './pulse'
import { spec as spectrum } from './spectrum'

type ChartId = ModelChart | ExpChart
interface Tab { id: ChartId; label: string; build(store: Store, say: (text: string) => void): View }

const single = (make: (s: AppState) => PlotSpec) => (store: Store, say: (text: string) => void): View =>
  plotView(store, () => make(store.get()), say)

function stack(className: string, views: View[]): View {
  return { el: h('div', { className }, ...views.map((v) => v.el)), update: () => views.forEach((v) => v.update()) }
}

const TABS: Record<'modeling' | 'experimental', Tab[]> = {
  modeling: [
    { id: 'pulse', label: 'Pulse', build: (store, say) =>
      stack('column', ([0, 1] as const).map((i) => plotView(store, () => pulse(store.get())[i], say, setTime(store)))) },
    { id: 'cep', label: 'CEP response', build: (store, say) => stack('row', [plotView(store, () => cep(store.get()), say), literatureView(store)]) },
    { id: 'spectrum', label: 'Spectrum', build: single(spectrum) },
    { id: 'ageing', label: 'Ageing', build: (store, say) =>
      stack('column', [plotView(store, () => ageing(store.get()), say), caption('Interpolated from 2D simulations. Hypothetical wear. The signal does not fall steadily.')]) },
    { id: 'map', label: 'Design map', build: (store, say) =>
      stack('column', [mapView(store, say), caption('Interpolated from 2D simulations, extrapolated under 5 nm. Pick a design to simulate it.')]) },
  ],
  experimental: [
    { id: 'live', label: 'Live', build: (store, say) => stack('row', [plotView(store, () => live(store.get()), say), dialView(store)]) },
    { id: 'history', label: 'History', build: (store, say) => stack('column', [plotView(store, () => history(store.get()), say), timelineView(store)]) },
  ],
}

const setTime = (store: Store) => (x: number) =>
  store.set({ timeFs: Math.round(Math.min(15, Math.max(-15, x)) * 10) / 10, playing: false })

/** A focusable canvas: pointer or arrow keys move the readout. onDrag makes it a time cursor. */
function plotView(store: Store, make: () => PlotSpec, say: (text: string) => void, onDrag?: (x: number) => void): View {
  const canvas = h('canvas', { tabIndex: 0, role: 'img' }) as HTMLCanvasElement
  const el = h('div', { className: onDrag ? 'plot draggable' : 'plot' }, canvas)
  let hover: number | undefined
  const positions = (spec: PlotSpec) => spec.series.find((s) => s.points.length)?.points.map(([x]) => x) ?? []
  const nearest = (xs: number[], x: number) => xs.reduce((best, v, i) => (Math.abs(v - x) < Math.abs(xs[best]! - x) ? i : best), 0)

  const update = () => {
    if (!canvas.isConnected) return
    const spec = make()
    drawPlot(canvas, spec, hover)
    const ranges = spec.series.filter((s) => s.points.length).map((s) => {
      const ys = s.points.map(([, y]) => y)
      return `${s.name} from ${valueText(spec.y, Math.min(...ys))} to ${valueText(spec.y, Math.max(...ys))}`
    })
    canvas.setAttribute('aria-label',
      [spec.title, ...ranges, ...(spec.markers ?? []).map((m) => `${m.label}: ${valueText(spec.y, m.y)}`), spec.message ?? '', 'Arrow keys read values.'].filter(Boolean).join('. '))
  }
  const show = (x: number | undefined) => {
    hover = x
    update()
    if (x === undefined) return say('')
    const spec = make()
    say([`${spec.x.label} ${valueText(spec.x, x)} ${spec.x.unit}`.trim(), ...readout(spec, x).map((r) => `${r.name} ${valueText(spec.y, r.value)}`)].join(' · '))
  }
  const at = (event: PointerEvent) => dataX(make(), canvas.clientWidth, event.offsetX)
  const snapped = (x: number) => { const xs = positions(make()); return xs.length ? xs[nearest(xs, x)] : undefined }

  canvas.addEventListener('pointermove', (e) => {
    if (onDrag && e.buttons === 1) onDrag(at(e))
    show(snapped(at(e)))
  })
  canvas.addEventListener('pointerdown', (e) => { if (onDrag) { canvas.setPointerCapture(e.pointerId); onDrag(at(e)) } })
  canvas.addEventListener('pointerleave', () => show(undefined))
  canvas.addEventListener('focus', () => { const spec = make(); show(snapped(hover ?? spec.markers?.[0]?.x ?? (spec.x.min + spec.x.max) / 2)) })
  canvas.addEventListener('blur', () => show(undefined))
  canvas.addEventListener('keydown', (e) => {
    const spec = make()
    const xs = positions(spec)
    if (!xs.length || !['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Escape'].includes(e.key)) return
    e.preventDefault()
    if (e.key === 'Escape') return show(undefined)
    const stepSize = Math.max(1, Math.round(xs.length / 100))
    const now = nearest(xs, hover ?? xs[0]!)
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? xs.length - 1 : now + (e.key === 'ArrowRight' ? stepSize : -stepSize)
    show(xs[Math.min(xs.length - 1, Math.max(0, next))])
  })
  new ResizeObserver(update).observe(el)
  return { el, update }
}

const caption = (text: string): View => ({ el: h('p', { className: 'note caption' }, text), update: () => {} })

/** This design beside the published values of Yang 2020. */
function literatureView(store: Store): View {
  const rows = literature(store.get()).map(([label]) => ({ label, here: h('td'), there: h('td') }))
  const el = h('div', { className: 'literature' }, h('h3', {}, 'Literature check'),
    h('table', {},
      h('thead', {}, h('tr', {}, h('td'),
        h('th', { scope: 'col' }, 'This design', h('span', { className: 'badge', 'data-provenance': 'estimated' }, PROVENANCE.estimated)),
        h('th', { scope: 'col' }, 'Yang 2020'))),
      h('tbody', {}, ...rows.map((r) => h('tr', {}, h('th', { scope: 'row' }, r.label), r.here, r.there)))),
    h('p', { className: 'note' }, CAPTION))
  const update = () => {
    if (!el.isConnected) return
    literature(store.get()).forEach(([, here, there], i) => { setText(rows[i]!.here, here); setText(rows[i]!.there, there) })
  }
  return { el, update }
}

function dialView(store: Store): View {
  const canvas = h('canvas', { role: 'img' }) as HTMLCanvasElement
  const text = h('p', { className: 'dial-text' })
  const el = h('div', { className: 'dial' }, h('h3', {}, 'Phase dial'), h('div', { className: 'plot' }, canvas), text,
    h('p', { className: 'note' }, 'Target dashed with its tolerance arc, mock measured solid.'))
  const update = () => {
    if (!canvas.isConnected) return
    drawDial(canvas, store.get())
    setText(text, dialText(store.get()))
    canvas.setAttribute('aria-label', dialText(store.get()))
  }
  new ResizeObserver(update).observe(el)
  return { el, update }
}

function timelineView(store: Store): View {
  const list = h('ol', { className: 'timeline', 'aria-label': 'Event timeline, oldest first' })
  const detail = h('p', { className: 'timeline-detail' }, 'Point at or focus a mark to read the event.')
  const legend = h('p', { className: 'note' }, Object.values(MARKS).map((m) => `${m.shape} ${m.name}`).join('   '))
  const el = h('div', { className: 'timeline-block' }, list, detail, legend)
  let shown: unknown
  const update = () => {
    const { events } = store.get().session.record
    if (events === shown) return
    shown = events
    list.replaceChildren(...timeline(store.get()).map((e) => {
      const mark = MARKS[e.kind]!
      const text = `${new Date(e.time).toLocaleTimeString()} ${mark.name}: ${e.text}`
      const show = () => setText(detail, text)
      return h('li', {}, h('button', { type: 'button', 'aria-label': text, 'data-kind': e.kind, onfocus: show, onpointerenter: show, onclick: show }, mark.shape))
    }))
    list.scrollLeft = list.scrollWidth
  }
  return { el, update }
}

export function mountCharts(el: HTMLElement, store: Store): void {
  const tabs = h('div', { role: 'tablist', 'aria-label': 'Charts' })
  const compare = h('button', {
    type: 'button', className: 'compare', 'data-tour': 'compare',
    title: 'Keeps the present design as the reference: charts draw it dotted, Key numbers show the differences with it.',
    onclick: () => {
      const { pinned, design, scenario } = store.get()
      store.set({ pinned: pinned ? null : { design, scenario } })
    },
  })
  const panel = h('div', { role: 'tabpanel', id: 'chart-panel', className: 'chart-panel' })
  const values = h('p', { className: 'readout', 'aria-live': 'polite' })
  el.append(h('div', { className: 'chart-bar' }, tabs, compare), panel, values)
  const say = (text: string) => setText(values, text)
  const select = (id: ChartId) => {
    const { mode, chart } = store.get()
    store.set({ chart: { ...chart, [mode]: id } })
  }

  let key = ''
  let view: View | undefined
  const update = () => {
    const s = store.get()
    const list = TABS[s.mode]
    const current = list.find((t) => t.id === s.chart[s.mode]) ?? list[0]!
    compare.hidden = s.mode !== 'modeling'
    setText(compare, s.pinned ? 'Clear reference' : 'Set as reference')
    const next = `${s.mode}:${current.id}`
    if (next !== key) {
      const focused = tabs.contains(document.activeElement)
      key = next
      tabs.replaceChildren(...list.map((t, i) => h('button', {
        type: 'button', role: 'tab', id: `tab-${t.id}`, 'data-tour': `tab-${t.id}`, 'aria-controls': 'chart-panel',
        'aria-selected': String(t === current), tabIndex: t === current ? 0 : -1, onclick: () => select(t.id),
        onkeydown: (e: KeyboardEvent) => {
          const move = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
          if (!move) return
          e.preventDefault()
          select(list[(i + move + list.length) % list.length]!.id)
        },
      }, t.label)))
      if (focused) tabs.querySelector<HTMLElement>('[aria-selected="true"]')!.focus()
      panel.setAttribute('aria-labelledby', `tab-${current.id}`)
      say('')
      view = current.build(store, say)
      panel.replaceChildren(view.el)
    }
    view!.update()
  }
  store.subscribe(update)
  update()
  void document.fonts.ready.then(update) // first drawn with the fallback font
}
