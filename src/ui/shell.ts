// Page frame: header, notices, the three columns, key numbers, footer.
import type { Provenance } from '../physics/types'
import { activeResult, pinnedResult, setMode, type AppState, type Mode, type Store } from '../state'
import { degradation, deviations } from '../twin/session'
import { h, PROVENANCE, setText } from './dom'

export interface Slots {
  actions: HTMLElement; loop: HTMLElement; settings: HTMLElement; primary: HTMLElement; bench: HTMLElement
  scene: HTMLElement; charts: HTMLElement; explain: HTMLElement; numbers: HTMLElement; mission: HTMLElement; log: HTMLElement
}

export interface KeyNumber { label: string; value: string; badge: Provenance; delta?: string }

const signed = (difference: number, digits: number, unit: string) => {
  const rounded = Number(difference.toFixed(digits))
  return `${rounded < 0 ? '-' : '+'}${Math.abs(rounded).toFixed(digits)}${unit}`
}

export function keyNumbers(s: AppState): KeyNumber[] {
  if (s.mode === 'modeling') {
    const r = activeResult(s)
    const ref = pinnedResult(s)
    const delta = (difference: () => number, digits: number, unit: string) => (ref ? signed(difference(), digits, unit) : undefined)
    return [
      { label: 'Field enhancement', value: `${r.enhancement.toFixed(2)}×`, badge: r.provenance.enhancement,
        delta: delta(() => r.enhancement - ref!.enhancement, 2, '×') },
      { label: 'Effective gap', value: `${r.effectiveGap.toFixed(1)} nm`, badge: 'estimated',
        delta: delta(() => r.effectiveGap - ref!.effectiveGap, 1, ' nm') },
      { label: 'Resonance', value: `${r.resonance.toFixed(0)} nm`, badge: r.provenance.spectrum,
        delta: delta(() => r.resonance - ref!.resonance, 0, ' nm') },
      { label: 'Pulse exposure', value: `10^${s.scenario.pulses.toFixed(1)}`, badge: 'estimated',
        delta: delta(() => s.scenario.pulses - s.pinned!.scenario.pulses, 1, ' decades') },
    ]
  }
  const { session } = s
  const live = session.status === 'ready' || session.status === 'running'
  const off = deviations(session)
  const mock = (label: string, value: string) => ({ label, value, badge: 'mock-measured' as const })
  return [
    mock('CEP deviation', live ? `${off.cep.toFixed(1)}°` : '—'),
    mock('CEO deviation', live ? `${off.ceo.toFixed(1)} Hz` : '—'),
    mock('Sensitivity', `${session.record.sensitivity.toFixed(0)}%`),
    mock('Degradation', `${degradation(session).toFixed(0)}%`),
  ]
}

export function mountShell(el: HTMLElement, store: Store): Slots {
  const slot = (tag: string, className: string) => h(tag, { className })
  const slots: Slots = {
    actions: slot('div', 'actions'), loop: slot('nav', 'loop'), settings: slot('div', 'settings'), primary: slot('div', 'primary-slot'),
    bench: slot('div', 'bench'), scene: slot('div', 'scene'), charts: slot('div', 'charts'), explain: slot('section', 'explain'),
    numbers: slot('section', 'numbers'), mission: slot('section', 'mission'), log: slot('section', 'events'),
  }
  slots.loop.setAttribute('aria-label', 'Twin loop')

  const modes = (['modeling', 'experimental'] as Mode[]).map((mode) => ({
    mode,
    button: h('button', { type: 'button', onclick: () => setMode(store, mode) }, mode === 'modeling' ? 'Modeling' : 'Experimental'),
  }))
  const status = h('p', { className: 'status', 'aria-live': 'polite' })
  const alert = h('p', { className: 'alert', role: 'alert' })
  const storage = h('p', { className: 'notice' }, 'Browser storage is unavailable or unreadable: nothing will be saved.')
  const noticeText = h('span', { role: 'status' })
  const notice = h('p', { className: 'notice' }, noticeText,
    h('button', { type: 'button', onclick: () => store.set({ notice: null }) }, 'Dismiss'))
  const help = h('button', { type: 'button', onclick: () => store.set({ introOpen: true }) }, 'Help')
  slots.actions.append(help)
  const numbers = h('dl', { className: 'metrics' })
  slots.numbers.append(h('h2', {}, 'Key numbers'), numbers)

  el.replaceChildren(
    h('header', {}, h('h1', {}, 'PHz Twin'),
      h('div', { className: 'modes', role: 'group', 'aria-label': 'Mode', 'data-tour': 'mode' }, ...modes.map((m) => m.button)),
      status, slots.actions),
    alert, storage, notice, slots.loop,
    h('main', { className: 'workspace' },
      h('aside', { className: 'left', 'aria-label': 'Settings and actions' }, slots.settings, slots.primary, slots.bench),
      h('div', { className: 'center' }, slots.scene, slots.charts),
      h('aside', { className: 'right', 'aria-label': 'Inspector' }, slots.explain, slots.numbers, slots.mission, slots.log)),
    h('footer', {}, 'Synthetic data. No hardware connected.'),
  )

  const update = () => {
    const s = store.get()
    el.dataset.mode = s.mode
    el.dataset.mission = s.mission?.id ?? ''
    for (const { mode, button } of modes) button.setAttribute('aria-pressed', String(s.mode === mode))
    const experimental = s.mode === 'experimental'
    const label = { disconnected: 'Disconnected', calibrating: 'Calibrating', ready: 'Ready', running: 'Running', 'safe-pause': 'Safe Pause' }
    setText(status, experimental ? `Mock antenna ${s.session.record.id}: ${label[s.session.status]}` : 'Virtual design, no device')
    const paused = experimental && s.session.status === 'safe-pause'
    setText(alert, paused ? 'Safe Pause: the mock laser is stopped and correction is disabled. Service the antenna to continue.' : '')
    storage.hidden = s.storageOk
    setText(noticeText, s.notice ?? '')
    notice.hidden = !s.notice
    numbers.replaceChildren(...keyNumbers(s).map((n) => h('div', {},
      h('dt', {}, n.label), h('dd', {}, n.value),
      ...(n.delta ? [h('dd', { className: 'delta' }, `vs reference ${n.delta}`)] : []),
      h('dd', { className: 'badge', 'data-provenance': n.badge }, PROVENANCE[n.badge]))))
  }
  store.subscribe(update)
  update()
  return slots
}
