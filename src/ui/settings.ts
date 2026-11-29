// Left panel: the settings of the selected loop step, essential first, the rest under "More settings".
import { residualPct } from '../adapters/mock'
import { exposureSeconds } from '../physics/proxy'
import { RANGES, type Design, type Metal, type Provenance, type Scenario } from '../physics/types'
import { activeResult, selectAsset, setMode, type AppState, type StepId, type Store } from '../state'
import { degradation, type Controls } from '../twin/session'
import { h, numberField, PROVENANCE, readLine, setText, type View } from './dom'
import { richText } from './explain'
import { STEPS } from './loop'

/** A collapsible block whose open state is remembered. */
export function disclosure(store: Store, id: string, summary: string, ...children: Node[]): HTMLElement {
  const el = h('details', { 'data-more': id }, h('summary', {}, summary), ...children) as HTMLDetailsElement
  el.open = store.get().moreOpen.includes(id)
  el.addEventListener('toggle', () => {
    const open = store.get().moreOpen
    if (el.open !== open.includes(id)) store.set({ moreOpen: el.open ? [...open, id] : open.filter((x) => x !== id) })
  })
  return el
}

export function mountSettings(el: HTMLElement, store: Store): void {
  const title = h('h2')
  const body = h('div')
  el.append(title, body)
  let key = ''
  let views: View[] = []

  const update = () => {
    const s = store.get()
    const step = s.selected[s.mode]
    const next = `${s.mode}:${step}:${s.mode === 'experimental' ? s.session.record.id : ''}`
    if (next !== key) {
      key = next
      views = []
      const add = (view: View) => { views.push(view); return view.el }
      setText(title, `${STEPS.find((x) => x.id === step)!.label} settings`)
      body.replaceChildren(...(s.mode === 'modeling' ? modeling : experimental)(store, step, add))
    }
    views.forEach((v) => v.update())
  }
  store.subscribe(update)
  update()
}

type Add = (view: View) => HTMLElement
type Panel = (store: Store, step: StepId, add: Add) => HTMLElement[]

const note = (text: string) => h('p', { className: 'note' }, ...richText(text))

/** A computed value, with its provenance badge. */
function result(provenance: Provenance, label: string, value: () => string): View {
  const view = readLine(label, value)
  view.el.append(h('span', { className: 'badge', 'data-provenance': provenance }, PROVENANCE[provenance]))
  return view
}

const modeling: Panel = (store, step, add) => {
  const design = (k: Exclude<keyof Design, 'material'>) =>
    add(numberField(k, () => store.get().design[k], (v) => store.set({ design: { ...store.get().design, [k]: v } })))
  const scenario = (k: keyof Scenario) =>
    add(numberField(k, () => store.get().scenario[k], (v) => store.set({ scenario: { ...store.get().scenario, [k]: v } })))
  const read = (label: string, value: (s: AppState) => string) => add(result('estimated', label, () => value(store.get())))

  switch (step) {
    case 'laser':
      return [design('lambda'), design('duration'), design('cep'),
        disclosure(store, 'modeling-laser', 'More settings', design('energy'), design('pol'), design('rep'))]
    case 'antenna':
      return [design('gap'), design('length'), add(metalSelect(store)),
        disclosure(store, 'modeling-antenna', 'More settings', design('radius')),
        h('h3', {}, 'Ageing scenario'), scenario('wear'),
        note('Wear is a hypothetical input. The pulse count never drives it.'),
        disclosure(store, 'modeling-ageing', 'More settings', scenario('pulses'),
          read('Exposure time', (s) => formatSeconds(exposureSeconds(s.design, s.scenario))))]
    case 'current':
      return [note('The antenna turns the optical waveform into a current that depends on the carrier-envelope phase (CEP). Values are normalized estimates.'),
        read('Response amplitude', (s) => activeResult(s).response.toFixed(3)),
        read('Response at the selected CEP', (s) => activeResult(s).cepResponse(s.design.cep).toFixed(3)),
        read('Local field at the pulse centre', (s) => activeResult(s).localWaveform(0).toFixed(3))]
    default:
      return [note(step === 'twin'
        ? 'The twin model compares a physical antenna with its prediction. Modeling has no physical antenna, so this step is inactive.'
        : 'Decisions act on a real laser and antenna. Modeling has neither, so this step is inactive.'),
        h('button', { type: 'button', onclick: () => setMode(store, 'experimental') }, 'Go to Experimental')]
  }
}

const experimental: Panel = (store, step, add) => {
  const record = () => store.get().session.record
  const control = (k: keyof Controls) =>
    add(numberField(k, () => record().controls[k], (v) => store.dispatch({ type: 'controls', patch: { [k]: v } })))
  const read = (label: string, value: (s: AppState) => string) => add(readLine(label, () => value(store.get())))
  const mock = (label: string, value: (s: AppState) => string) => add(result('mock-measured', label, () => value(store.get())))
  const threshold = (k: 'warn' | 'critical') => {
    const other = k === 'warn' ? 'critical' : 'warn'
    let kept: number | undefined
    const view = numberField(k, () => record().controls[k], (v) => {
      // put the other threshold back first: only the value finally entered may move it, not the digits on the way
      if (kept !== undefined) store.dispatch({ type: 'controls', patch: { [other]: kept } })
      store.dispatch({ type: 'controls', patch: { [k]: v } })
    })
    view.el.addEventListener('focusin', () => { kept ??= record().controls[other] })
    view.el.addEventListener('focusout', (e) => { if (!view.el.contains(e.relatedTarget as Node | null)) kept = undefined })
    return add(view)
  }

  switch (step) {
    case 'laser': {
      const settings = (['lambda', 'duration', 'energy', 'cep', 'pol', 'rep'] as const).map((k) =>
        read(RANGES[k].label, () => `${record().design[k]} ${RANGES[k].unit}`))
      return [control('targetCep'), control('targetCeo'),
        disclosure(store, 'experimental-laser', 'More settings', note('Laser settings from the antenna record, read-only.'), ...settings)]
    }
    case 'antenna':
      return [add(assetSelect(store)),
        mock('Health', (s) => {
          const worn = degradation(s.session)
          const { warn, critical } = s.session.record.controls
          const word = s.session.record.safePause ? 'Critical, in Safe Pause' : worn >= critical ? 'Critical' : worn >= warn ? 'Service recommended' : 'Normal'
          return `${Math.round(s.session.record.sensitivity)}% sensitivity, ${word}`
        }),
        mock('Recorded pulses', (s) => s.session.record.totalPulses.toExponential(2)),
        disclosure(store, 'experimental-antenna', 'More settings', h('h3', {}, 'Record history'), add(historyList(store)))]
    case 'current': {
      const amplitude = (sensitivity: number, s: AppState) => ((activeResult(s).response * sensitivity) / 100).toFixed(3)
      return [note('Normalized synthetic current. No instrument is connected.'),
        add(result('estimated', 'Predicted amplitude', () => amplitude(record().refSensitivity, store.get()))),
        mock('Measured amplitude (mock)', (s) => (residualPct(activeResult(s), s.session) === null ? '—' : amplitude(s.session.record.sensitivity, s))),
        mock('Difference, RMS over predicted', (s) => {
          const residual = residualPct(activeResult(s), s.session)
          return residual === null ? '—' : `${residual.toFixed(1)}%`
        })]
    }
    case 'twin': {
      const calibrate = h('button', { type: 'button', 'data-tour': 'calibrate', onclick: () => store.dispatch({ type: 'calibrate' }) }, 'Calibrate now')
      return [
        read('Calibration', (s) => {
          const { status, calibrationRequested, autoCalibrating } = s.session
          if (status === 'calibrating') return 'Calibrating…'
          if (status === 'safe-pause') return 'Invalid, service required'
          if (status === 'disconnected') return 'Required'
          return calibrationRequested ? 'Requested' : autoCalibrating ? 'Just updated (mock)' : 'Valid (mock)'
        }),
        read('Calibration age', (s) => {
          const { status, elapsed, lastCalibration } = s.session
          return status === 'ready' || status === 'running' ? `${elapsed - lastCalibration} s of running time` : '—'
        }),
        add({ el: calibrate, update: () => {
          const { status } = store.get().session
          calibrate.setAttribute('aria-disabled', String(status !== 'ready' && status !== 'running'))
        } }),
        disclosure(store, 'experimental-twin', 'More settings', control('interval')),
      ]
    }
    case 'decision':
      return [control('tolCep'), control('tolCeo'), mock('Corrections', (s) => String(s.session.record.corrections)),
        disclosure(store, 'experimental-decision', 'More settings', threshold('warn'), threshold('critical'))]
  }
}

function metalSelect(store: Store): View {
  const select = h('select', { id: 'field-material' },
    ...(['Au', 'Ag', 'Cu', 'Al'] as Metal[]).map((m) => h('option', { value: m }, m))) as HTMLSelectElement
  select.addEventListener('change', () => store.set({ design: { ...store.get().design, material: select.value as Metal } }))
  const update = () => { select.value = store.get().design.material }
  update()
  return { el: h('div', { className: 'line', 'data-tour': 'material' }, h('label', { for: 'field-material' }, 'Metal'), select), update }
}

function assetSelect(store: Store): View {
  const select = h('select', { id: 'field-asset' }) as HTMLSelectElement
  select.addEventListener('change', () => { selectAsset(store, select.value); update() })
  let listed = ''
  const update = () => {
    const { records, session } = store.get()
    const ids = [...new Set([...Object.keys(records), session.record.id])].sort()
    if (ids.join() !== listed) {
      listed = ids.join()
      select.replaceChildren(...ids.map((id) => h('option', { value: id }, id)))
    }
    select.value = session.record.id
    select.disabled = session.status === 'calibrating'
  }
  update()
  return { el: h('div', { className: 'line', 'data-tour': 'asset' }, h('label', { for: 'field-asset' }, 'Antenna'), select), update }
}

function historyList(store: Store): View {
  const list = h('ol', { className: 'history' })
  let shown: unknown
  const update = () => {
    const { history } = store.get().session.record
    if (history === shown) return
    shown = history
    list.replaceChildren(...(history.length
      ? history.slice(-20).reverse().map((e) =>
        h('li', {}, `${new Date(e.time).toLocaleString()}: ${e.event}, ${Math.round(e.sensitivity)}% (mock)`))
      : [h('li', {}, 'No calibration or service yet.')]))
  }
  update()
  return { el: list, update }
}

export function formatSeconds(s: number): string {
  if (s < 120) return `${s.toPrecision(3)} s`
  if (s < 7200) return `${(s / 60).toPrecision(3)} min`
  if (s < 172800) return `${(s / 3600).toPrecision(3)} h`
  return `${(s / 86400).toPrecision(3)} days`
}
