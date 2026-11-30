// The twin loop strip: the visible structure of the interface.
import { residualPct } from '../adapters/mock'
import { activeResult, type AppState, type StepId, type Store } from '../state'
import { degradation, deviations } from '../twin/session'
import { h } from './dom'
import { formatCurrent } from './format'
import { richText } from './explain'

type LinkState = 'idle' | 'active' | 'broken' | 'blocked'
export interface LoopModel {
  steps: { id: StepId; label: string; value: string; status: string; inactive: boolean }[]
  links: { from: StepId; to: StepId; state: LinkState }[]
  message: string | null
}

export const STEPS: { id: StepId; label: string }[] = [
  { id: 'laser', label: 'Laser' }, { id: 'antenna', label: 'Antenna' }, { id: 'current', label: 'Photocurrent' },
  { id: 'twin', label: 'Twin model' }, { id: 'decision', label: 'Decision' },
]

export function loopModel(s: AppState): LoopModel {
  const modeling = s.mode === 'modeling'
  const text = modeling ? modelingTexts(s) : experimentalTexts(s)
  const steps = STEPS.map(({ id, label }) => ({
    id, label, value: text[id][0], status: text[id][1], inactive: modeling && (id === 'twin' || id === 'decision'),
  }))
  const links = STEPS.map(({ id }, i) => {
    const to = STEPS[(i + 1) % STEPS.length]!.id
    return { from: id, to, state: linkState(s, id, to) }
  })
  return { steps, links, message: modeling ? 'No physical antenna connected. This is a digital model.' : 'Mock hardware: the laser and the antenna are simulated.' }
}

function linkState(s: AppState, from: StepId, to: StepId): LinkState {
  if (s.mode === 'modeling') return from === 'laser' || from === 'antenna' ? 'idle' : 'broken'
  const { status, elapsed, lastCorrection } = s.session
  if (status === 'disconnected') return 'broken'
  if (status === 'safe-pause') return to === 'laser' ? 'blocked' : 'idle'
  if (status !== 'running') return 'idle'
  if (to === 'laser') return lastCorrection === elapsed ? 'active' : 'idle'
  return 'active'
}

type Texts = Record<StepId, [value: string, status: string]>

function modelingTexts(s: AppState): Texts {
  const { design } = s
  return {
    laser: [`${design.lambda} nm, ${design.duration} fs`, 'Design'],
    antenna: [`${design.gap} nm gap, ${design.material}`, 'Design'],
    current: [formatCurrent(activeResult(s).emissionSummary.cepAmplitude), 'Estimated'],
    twin: ['Inactive', 'Needs an antenna'],
    decision: ['Inactive', 'Needs an antenna'],
  }
}

function experimentalTexts(s: AppState): Texts {
  const session = s.session
  const { status, record } = session
  const live = status === 'ready' || status === 'running'
  const worn = degradation(session)
  const { warn, critical, tolCep, tolCeo } = record.controls
  const residual = residualPct(activeResult(s), session)
  const off = deviations(session)
  const outside = Math.abs(off.cep) > tolCep || Math.abs(off.ceo) > tolCeo

  const decision =
    status === 'safe-pause' ? 'Safe Pause'
    : status === 'ready' ? 'Waiting to start'
    : status !== 'running' ? 'Waiting'
    : session.lastCorrection === session.elapsed ? 'Correction sent'
    : session.autoCalibrating ? 'Recalibrating'
    : outside ? 'Correction pending'
    : 'No action'

  return {
    laser: status === 'disconnected' ? ['Not connected', 'Mock']
      : status === 'safe-pause' ? ['Stopped', 'Mock']
      : [`CEP ${session.actualCep.toFixed(1)}°, CEO ${session.actualCeo.toFixed(1)} Hz`, 'Mock'],
    antenna: [`${record.id}, ${Math.round(record.sensitivity)}%`, worn >= critical ? 'Critical' : worn >= warn ? 'Service' : 'Healthy'],
    current: live
      ? [`Amplitude ${formatCurrent((activeResult(s).emissionSummary.cepAmplitude * record.sensitivity) / 100)}`, 'Mock measured']
      : ['No signal', 'Mock'],
    twin: residual !== null ? [`Residual ${residual.toFixed(1)}%`, 'Calibrated']
      : status === 'calibrating' ? ['Calibrating', 'In progress']
      : status === 'safe-pause' ? ['Not calibrated', 'Service required']
      : ['Not calibrated', 'Connect first'],
    decision: [decision, `${record.corrections} correction${record.corrections === 1 ? '' : 's'}`],
  }
}

export function mountLoop(el: HTMLElement, store: Store): void {
  const buttons = new Map<StepId, { button: HTMLElement; value: HTMLElement; status: HTMLElement }>()
  const links = new Map<StepId, { link: HTMLElement; label: HTMLElement }>()
  const row = h('div', { className: 'loop-row' })
  const back = h('div', { className: 'link return' })
  for (const [i, { id, label }] of STEPS.entries()) {
    const value = h('strong', { className: 'step-value' })
    const status = h('span', { className: 'step-status' })
    const button = h('button', {
      type: 'button', className: 'step', 'data-tour': `step-${id}`,
      onclick: () => { const s = store.get(); store.set({ selected: { ...s.selected, [s.mode]: id } }) },
    }, h('span', { className: 'step-name' }, label), value, status)
    buttons.set(id, { button, value, status })
    row.append(button)
    const word = h('span', { className: 'link-label' })
    const isReturn = i === STEPS.length - 1
    const link = isReturn ? back : h('div', { className: 'link' })
    link.append(word)
    links.set(id, { link, label: word })
    if (!isReturn) row.append(link)
  }
  const message = h('p', { className: 'loop-message' })
  el.append(row, back, message)

  const update = () => {
    const s = store.get()
    const model = loopModel(s)
    for (const step of model.steps) {
      const view = buttons.get(step.id)!
      view.value.textContent = step.value
      view.status.textContent = step.status
      view.button.classList.toggle('inactive', step.inactive)
      view.button.setAttribute('aria-pressed', String(s.selected[s.mode] === step.id))
    }
    for (const { from, to, state } of model.links) {
      const { link, label } = links.get(from)!
      // one pulse per real change: a new state, or a new measurement second
      const changed = link.dataset.state !== state || (state === 'active' && link.dataset.tick !== String(s.session.elapsed))
      link.dataset.state = state
      link.dataset.tick = String(s.session.elapsed)
      const name = to === 'laser' ? 'Correction link' : 'Link'
      const word = state === 'broken' ? 'broken' : state === 'blocked' ? 'stopped' : state === 'active' ? 'active' : 'idle'
      label.textContent = to === 'laser' ? `correction: ${word}` : word
      link.title = `${name} ${word}`
      if (changed) {
        link.classList.remove('pulse')
        void link.offsetWidth // restart the animation
        if (state === 'active') link.classList.add('pulse')
      }
    }
    // rebuilt only on change: it holds a focusable term
    if (message.dataset.text !== model.message) {
      message.dataset.text = model.message ?? ''
      message.replaceChildren(...richText(model.message ?? ''))
    }
  }
  store.subscribe(update)
  update()
}
