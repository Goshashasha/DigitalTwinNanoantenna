// "What this means": plain sentences written by rules from the current state, and the term definitions.
import { residualPct } from '../adapters/mock'
import { MEASURABLE } from '../physics/emission'
import { picture } from '../onboarding/pictures'
import { GLOSSARY, withTerms, type Term } from '../onboarding/glossary'
import { bestAt, laserShare, sharePercent } from '../physics/share'
import type { Provenance } from '../physics/types'
import { activeResult, estimateResult, type AppState, type Store } from '../state'
import { degradation, deviations } from '../twin/session'
import { badge, h, ORIGIN } from './dom'
import { formatShare } from './format'

type Tone = 'neutral' | 'service' | 'critical'
type Sentence = { text: string; tone: Tone }
const say = (text: string, tone: Tone = 'neutral'): Sentence => ({ text, tone })

/** 1 to 3 sentences, most important first. */
export function explain(s: AppState): Sentence[] {
  return (s.mode === 'modeling' ? modeling(s) : experimental(s)).slice(0, 3)
}

function experimental(s: AppState): Sentence[] {
  const { session } = s
  const { status, record } = session
  const { warn, critical, tolCep, tolCeo } = record.controls
  const worn = degradation(session)
  const percent = (v: number) => `${Math.round(v * 10) / 10}%`

  if (status === 'safe-pause')
    return [say(`Safe Pause: sensitivity fell to ${percent(record.sensitivity)} and the mock laser is stopped, so choose Service antenna, then start again.`, 'critical')]

  const out: Sentence[] = []
  if (worn >= warn)
    out.push(say(`Service recommended: degradation is ${percent(worn)}, at or above the ${warn}% threshold, and Safe Pause follows at ${critical}%.`, 'service'))
  if (status === 'disconnected')
    return [...out, say('The antenna is not connected, so the model has no valid calibration: choose Connect antenna.')]
  if (status === 'calibrating')
    return [...out, say('Calibrating: the twin is recording the reference response of the antenna (mock).')]

  const residual = residualPct(activeResult(s), session)!
  // a drift explains the difference by itself: calibrating would not change it
  const drifted = Math.abs(deviations(session).cep) > 0.05 || Math.abs(deviations(session).ceo) > 0.05
  if (residual > 5 && !drifted)
    out.push(say(`Calibration needed if this lasts: measured and predicted current differ by ${residual.toFixed(1)}%, above 5%${status === 'running' ? ', and Calibrate now is in the Twin model step' : ', so choose Calibrate now in the Twin model step'}.`, 'service'))

  const correction = record.events.find((e) => e.kind === 'correction')
  if (status === 'running' && session.lastCorrection === session.elapsed && correction)
    out.push(say(`Correction just made: the mock laser went from ${correction.before} back to the target ${correction.target}.`))

  const off = deviations(session)
  const moved = [
    Math.abs(off.cep) > 0.05 && `${off.cep.toFixed(1)}° in phase`,
    Math.abs(off.ceo) > 0.05 && `${off.ceo.toFixed(1)} Hz in frequency`,
  ].filter(Boolean).join(' and ')
  const outside = Math.abs(off.cep) > tolCep || Math.abs(off.ceo) > tolCeo
  if (moved)
    out.push(outside
      ? say(`The laser is ${moved} from target, outside the tolerance of ±${tolCep}° and ±${tolCeo} Hz, so a correction is due on the next running second.`, 'service')
      : say(`The laser is ${moved} from target, within tolerance (±${tolCep}°, ±${tolCeo} Hz), so the twin does nothing.`))
  else if (status === 'running' && residual <= 5)
    out.push(say(`Running normally: phase and frequency are on target and measured and predicted current differ by ${residual.toFixed(1)}%.`))

  if (status === 'ready') out.push(say('Ready: the antenna is calibrated, so choose Start experiment.'))
  if (!out.length) out.push(say(`Running: measured and predicted current differ by ${residual.toFixed(1)}%.`))
  return out
}

function modeling(s: AppState): Sentence[] {
  const r = activeResult(s)
  const { lambda, pol } = s.design
  const { wear } = s.scenario
  const out: Sentence[] = []
  if (pol > 60)
    out.push(say(`Polarization is ${pol}°: the field is far from the antenna axis, so the field enhancement is only ${r.enhancement.toFixed(1)}×.`, 'service'))
  const tuned = laserShare(r, lambda)
  if (tuned !== null)
    out.push(say(`The laser is at ${sharePercent(tuned)} % of this antenna's best response, which is ${bestAt(r)}.${tuned >= 0.95 ? ' The antenna is tuned.' : ''}`))
  if (wear > 0) {
    // the wear sentence names the new gap, so it stands in for the gap sentence
    out.push(say(`Wear ${wear}% is a hypothetical scenario: it widens the gap to ${r.effectiveGap.toFixed(1)} nm and rounds the tips to ${r.effectiveRadius.toFixed(1)} nm.`))
    // two estimates: an estimate and a simulation are never compared
    const worn = estimateResult(s.design, wear).emissionSummary.cepAmplitude
    if (worn >= MEASURABLE && worn > estimateResult(s.design, 0).emissionSummary.cepAmplitude)
      out.push(say('At this setting wear raises the phase signal. It depends on how the half-cycles balance, as Yang 2020 also cautions.'))
  } else if (r.effectiveGap < 10)
    out.push(say(`The ${r.effectiveGap.toFixed(1)} nm gap is narrow, which concentrates the field strongly.`))
  else if (r.effectiveGap > 30)
    out.push(say(`The ${r.effectiveGap.toFixed(1)} nm gap is wide, which concentrates the field much less.`))
  else
    out.push(say(`The ${r.effectiveGap.toFixed(1)} nm gap concentrates the field between the tips: a narrower gap would strengthen it.`))
  const { share, totalCurrent, peakField, beyondRange } = r.emissionSummary
  const cycles = (s.design.duration * 299.792458) / lambda
  const range = beyondRange ? `; the ${peakField.toFixed(0)} V/nm peak field is beyond the range where this simple law is reliable` : ''
  out.push(say(`The ${s.design.duration} fs pulse holds ${cycles.toFixed(1)} optical cycles, and ${totalCurrent < MEASURABLE ? 'the emitted current is too weak to measure' : `the phase signal is ${formatShare(share)} of the emitted current`}${range}.`,
    beyondRange ? 'service' : 'neutral'))
  return out
}

let popover: HTMLElement | undefined
let owner: HTMLElement | undefined
let closing = 0

function close() {
  clearTimeout(closing)
  if (!popover || !owner) return
  popover.hidePopover()
  owner.setAttribute('aria-expanded', 'false')
  owner.removeAttribute('aria-describedby')
  owner = undefined
}
const closeSoon = () => { clearTimeout(closing); closing = window.setTimeout(close, 150) }

function open(button: HTMLElement, term: Term) {
  clearTimeout(closing)
  if (owner === button) return
  close()
  if (!popover) {
    popover = h('div', { id: 'term-popover', role: 'tooltip', popover: 'manual', className: 'term-popover' })
    popover.addEventListener('pointerenter', () => clearTimeout(closing))
    popover.addEventListener('pointerleave', closeSoon)
    document.body.append(popover)
    // capture phase: Escape closes the definition before anything else reacts to it
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && owner) { e.preventDefault(); e.stopPropagation(); close() } }, true)
  }
  popover.replaceChildren(h('strong', {}, term.term), h('p', {}, term.meaning), h('p', {}, `Why it matters here: ${term.why}`),
    ...(term.source ? [h('p', { className: 'note' }, `Source: ${term.source.split('/').pop()!.replace(/\.pdf$/, '')}`)] : []))
  popover.showPopover()
  owner = button
  button.setAttribute('aria-expanded', 'true')
  button.setAttribute('aria-describedby', 'term-popover')
  // under the word, or above it near the bottom edge: never over what it explains
  const at = button.getBoundingClientRect(), box = popover.getBoundingClientRect()
  const left = Math.max(8, Math.min(at.left, document.documentElement.clientWidth - box.width - 8))
  const below = at.bottom + 6
  popover.style.left = `${left}px`
  popover.style.top = `${below + box.height <= window.innerHeight - 8 ? below : Math.max(8, at.top - box.height - 6)}px`
}

export function termButton(term: Term, text: string): HTMLElement {
  const button = h('button', { type: 'button', className: 'term', 'data-term': term.id, 'aria-expanded': 'false' }, text)
  button.addEventListener('pointerenter', () => open(button, term))
  button.addEventListener('pointerleave', () => { if (document.activeElement !== button) closeSoon() })
  button.addEventListener('focus', () => open(button, term))
  button.addEventListener('blur', close)
  button.addEventListener('click', () => open(button, term)) // tap
  return button
}

/** A text with its terms underlined and explained. */
export const richText = (text: string): (Node | string)[] =>
  withTerms(text).map((part) => (typeof part === 'string' ? part : termButton(part.term, part.text)))

/** What holds for the whole application, before the notes of the result on screen. */
const ASSUMPTIONS = [
  'Synthetic data. No hardware connected: the laser and the antenna of Experimental are simulated.',
  'The 2D simulation is not validated against measurements.',
  'Experimental draws the registered geometry: it is not measured.',
  'Wear is a hypothetical input. The pulse count never drives it.',
  'Ageing and Design map are interpolated from 2D simulations, extrapolated under 5 nm.',
  'The surrounding index is the mean of air and glass by default.',
]

export function mountExplain(el: HTMLElement, store: Store): void {
  const list = h('div', { className: 'sentences', 'aria-live': 'polite' })
  const glossary = h('details', { className: 'glossary' }, h('summary', {}, 'All terms'),
    h('ul', {}, ...GLOSSARY.map((t) => h('li', {}, termButton(t, t.term)))))
  const assumptions = h('ul', { className: 'assumptions note', 'aria-label': 'Assumptions of the model' })
  const introduction = h('div', { className: 'help-intro' }, picture('field'),
    h('button', { type: 'button', onclick: () => store.set({ introOpen: true }) }, 'Watch the 3D introduction'))
  const origins = h('dl', { className: 'origins' }, ...(Object.keys(ORIGIN) as Provenance[]).flatMap((p) =>
    [h('dt', {}, badge('span', p)), h('dd', {}, ORIGIN[p])]))
  el.append(h('h3', {}, 'What this means'), list, h('h3', {}, 'See it in 3D'), introduction,
    h('details', { className: 'glossary' }, h('summary', {}, 'Where each value comes from'), origins),
    h('details', { className: 'glossary' }, h('summary', {}, 'Model assumptions'), assumptions), glossary)
  let shown = ''
  let noted = ''
  const update = () => {
    const { notes } = activeResult(store.get())
    if (notes.join('|') !== noted) {
      noted = notes.join('|')
      assumptions.replaceChildren(...[...ASSUMPTIONS, ...notes].map((text) => h('li', {}, text)))
    }
    const sentences = explain(store.get())
    const next = sentences.map((x) => `${x.tone}:${x.text}`).join('|')
    if (next === shown) return
    shown = next
    const focused = list.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.term : undefined
    if (owner && list.contains(owner)) close()
    list.replaceChildren(...sentences.map((x) => h('p', { 'data-tone': x.tone }, ...richText(x.text))))
    if (focused) list.querySelector<HTMLElement>(`[data-term="${focused}"]`)?.focus()
  }
  store.subscribe(update)
  update()
}
