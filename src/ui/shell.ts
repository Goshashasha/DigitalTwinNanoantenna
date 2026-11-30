// Page frame: header, notices, the three columns, key numbers.
import { MEASURABLE } from '../physics/emission'
import { laserShare, sharePercent } from '../physics/share'
import type { Provenance } from '../physics/types'
import { activeResult, pinnedResult, setMode, type AppState, type Mode, type Store } from '../state'
import { degradation, deviations } from '../twin/session'
import { badge, h, PROVENANCE, setText } from './dom'
import { foldButton } from './fold'
import { formatCurrent, formatShare } from './format'
import { mountPanels } from './panels'

export interface Slots {
  actions: HTMLElement; loop: HTMLElement; settings: HTMLElement; primary: HTMLElement; bench: HTMLElement
  scene: HTMLElement; charts: HTMLElement; explain: HTMLElement; numbers: HTMLElement; coach: HTMLElement; tutorial: HTMLElement; log: HTMLElement
}

export interface KeyNumber { label: string; value: string; meaning: string; badge: Provenance; delta?: string; note?: string }
const INCOMPARABLE = 'vs reference: not comparable, estimated and simulated'

const signed = (difference: number, digits: number, unit: string) => {
  const rounded = Number(difference.toFixed(digits))
  return `${rounded < 0 ? '-' : '+'}${Math.abs(rounded).toFixed(digits)}${unit}`
}
/** A signed difference in a format that spans decades; "below …" takes no sign. */
const signedWith = (format: (v: number) => string, difference: number) => {
  const text = format(Math.abs(difference))
  return text.startsWith('below') ? text : `${difference < 0 ? '−' : '+'}${text}`
}

export function keyNumbers(s: AppState): KeyNumber[] {
  if (s.mode === 'modeling') {
    const r = activeResult(s)
    const pinned = pinnedResult(s)
    // an estimate and a simulation are never compared: no difference, only the reason
    const ref = pinned?.provenance.field === r.provenance.field ? pinned : null
    const note = pinned && !ref ? INCOMPARABLE : undefined
    const now = r.emissionSummary, was = ref?.emissionSummary
    const tuning = laserShare(r, s.design.lambda), wasTuning = ref && laserShare(ref, s.pinned!.design.lambda)
    const numbers: KeyNumber[] = [
      { label: 'Field enhancement', value: `${r.enhancement.toFixed(2)}×`, meaning: 'How many times the antenna amplifies the light in the gap.', badge: r.provenance.enhancement,
        delta: ref ? signed(r.enhancement - ref.enhancement, 2, '×') : undefined },
      { label: 'Laser tuning', value: tuning === null ? '—' : `${sharePercent(tuning)} %`, badge: r.provenance.spectrum,
        meaning: 'Response at the laser wavelength, against the best this antenna can give. Tuned from 95 %.',
        delta: tuning !== null && typeof wasTuning === 'number' ? signed(sharePercent(tuning) - sharePercent(wasTuning), 0, ' %') : undefined },
      { label: 'Peak local field', value: `${now.peakField.toFixed(1)} V/nm`, meaning: 'Strongest field reached in the gap during the pulse.', badge: r.provenance.field,
        delta: was && signed(now.peakField - was.peakField, 1, ' V/nm') },
      { label: 'CEP-sensitive current', value: formatCurrent(now.cepAmplitude), meaning: 'The useful signal: the part of the current that follows the phase of the light.', badge: r.provenance.current,
        delta: was && signedWith(formatCurrent, now.cepAmplitude - was.cepAmplitude) },
      { label: 'Share of total', value: now.totalCurrent < MEASURABLE ? '—' : formatShare(now.share), meaning: 'How much of the emitted current is useful signal.', badge: r.provenance.current,
        delta: was && now.totalCurrent >= MEASURABLE && was.totalCurrent >= MEASURABLE ? signedWith(formatShare, now.share - was.share) : undefined },
    ]
    return note ? numbers.map((n) => ({ ...n, note })) : numbers
  }
  const { session } = s
  const live = session.status === 'ready' || session.status === 'running'
  const off = deviations(session)
  const mock = (label: string, value: string, meaning: string) => ({ label, value, meaning, badge: 'mock-measured' as const })
  return [
    mock('CEP deviation', live ? `${off.cep.toFixed(1)}°` : '—', 'How far the phase of the laser is from its target.'),
    mock('CEO deviation', live ? `${off.ceo.toFixed(1)} Hz` : '—', 'How far the phase frequency is from its target.'),
    mock('Sensitivity', `${session.record.sensitivity.toFixed(0)}%`, 'Signal the antenna still gives, against a new one.'),
    mock('Degradation', `${degradation(session).toFixed(0)}%`, 'What wear has cost since the last service.'),
  ]
}

export function mountShell(el: HTMLElement, store: Store): Slots {
  const slot = (tag: string, className: string) => h(tag, { className })
  const slots: Slots = {
    actions: slot('div', 'actions'), loop: slot('nav', 'loop'), settings: slot('div', 'settings'), primary: slot('div', 'primary-slot'),
    bench: slot('div', 'bench'), scene: slot('div', 'scene'), charts: slot('div', 'charts'), explain: slot('div', 'explain'),
    numbers: slot('div', 'numbers'), coach: slot('section', 'coach'), tutorial: slot('div', 'tutorial'), log: slot('div', 'events'),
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
  const numbers = h('dl', { className: 'metrics' })
  slots.numbers.append(numbers)
  const panel = mountPanels(store, slots.actions, { tutorial: slots.tutorial, numbers: slots.numbers, log: slots.log, help: slots.explain })
  const right = h('aside', { className: 'right', 'aria-label': 'Panels' }, slots.coach, panel)

  const left = h('aside', { className: 'left', 'aria-label': 'Settings and actions' })
  left.append(foldButton(store, 'settings', left), slots.settings, slots.primary, slots.bench)

  el.replaceChildren(
    h('header', {}, h('h1', {}, 'PHz Twin'),
      h('div', { className: 'modes', role: 'group', 'aria-label': 'Mode', 'data-tour': 'mode' }, ...modes.map((m) => m.button)),
      status, slots.actions),
    alert, storage, notice, slots.loop,
    h('main', { className: 'workspace' },
      left,
      h('div', { className: 'center' }, slots.scene, slots.charts),
      right),
  )

  let rows: { label: string; name: HTMLElement; value: HTMLElement; delta: HTMLElement; origin: HTMLElement }[] = []
  const update = () => {
    const s = store.get()
    el.dataset.mode = s.mode
    right.hidden = s.panel === null && !s.tutorial
    el.dataset.tutorial = s.tutorial?.id ?? ''
    for (const { mode, button } of modes) button.setAttribute('aria-pressed', String(s.mode === mode))
    const experimental = s.mode === 'experimental'
    const label = { disconnected: 'Disconnected', calibrating: 'Calibrating', ready: 'Ready', running: 'Running', 'safe-pause': 'Safe Pause' }
    setText(status, experimental ? `Mock antenna ${s.session.record.id}: ${label[s.session.status]}` : '')
    const paused = experimental && s.session.status === 'safe-pause'
    setText(alert, paused ? 'Safe Pause: the mock laser is stopped and correction is disabled. Service the antenna to continue.' : '')
    storage.hidden = s.storageOk
    setText(noticeText, s.notice ?? '')
    notice.hidden = !s.notice
    const list = keyNumbers(s)
    // kept from one update to the next: a meaning opened by the user stays open
    if (list.map((n) => n.label).join() !== rows.map((r) => r.label).join()) {
      rows = list.map(({ label, meaning }) => ({ label, value: h('dd'), delta: h('dd', { className: 'delta' }), origin: h('dd'),
        name: h('dt', {}, h('details', {}, h('summary', {}, label), h('p', { className: 'note' }, meaning))) }))
      numbers.replaceChildren(...rows.map((r) => h('div', {}, r.name, r.value, r.origin, r.delta)))
    }
    list.forEach((n, i) => {
      const { value, delta, origin } = rows[i]!
      setText(value, n.value)
      setText(delta, n.delta ? `vs reference ${n.delta}` : n.note ?? '')
      if (origin.textContent !== PROVENANCE[n.badge]) origin.replaceChildren(badge('span', n.badge))
    })
  }
  store.subscribe(update)
  update()
  return slots
}
