import { existsSync } from 'node:fs'
import { expect, test } from 'vitest'
import { GLOSSARY, withTerms } from '../src/onboarding/glossary'
import { DEFAULT_DESIGN, RANGES } from '../src/physics/types'
import { createStore, setMode, type Store } from '../src/state'
import type { Action } from '../src/twin/session'
import { explain } from '../src/ui/explain'
import { memoryStorage } from './storage'

const open = () => createStore(memoryStorage(), () => 'now')
const act = (store: Store, ...actions: Action[]) => actions.forEach((a) => store.dispatch(a))
const tick: Action = { type: 'tick' }
const said = (store: Store) => explain(store.get()).map((e) => e.text).join(' ')
const experimental = (...actions: Action[]) => { const store = open(); setMode(store, 'experimental'); act(store, ...actions); return store }
const ready = (...more: Action[]) => experimental({ type: 'connect' }, tick, ...more)
const running = (...more: Action[]) => ready({ type: 'start' }, ...more)
const design = (patch: Partial<typeof DEFAULT_DESIGN>, wear = 0) => {
  const store = open(); store.set({ design: { ...DEFAULT_DESIGN, ...patch }, scenario: { wear, pulses: 9 } }); return store
}

test('Safe Pause comes first and says what to do', () => {
  const store = running({ type: 'disturb', loss: 35 }, tick)
  const [first] = explain(store.get())
  expect(first!.tone).toBe('critical')
  expect(first!.text).toContain('Safe Pause'); expect(first!.text).toContain('Service antenna'); expect(first!.text).toContain('65%')
})

test('service recommended gives the degradation and the threshold', () => {
  const [first] = explain(running({ type: 'disturb', loss: 20 }, tick, tick).get())
  expect(first!.tone).toBe('service'); expect(first!.text).toContain('20%'); expect(first!.text).toContain('15%')
})

test('calibration is needed when disconnected', () => {
  expect(said(experimental())).toContain('Connect antenna')
})

test('calibration is needed when the residual is above 5 %', () => {
  const text = said(ready({ type: 'disturb', loss: 8 }))
  expect(text).toContain('Calibration needed'); expect(text).toMatch(/differ by \d+\.\d%/); expect(text).toContain('Calibrate now')
})

test('a correction on the last tick gives the values', () => {
  const store = running({ type: 'disturb', ceo: 8 }, tick)
  expect(said(store)).toContain('Correction just made'); expect(said(store)).toContain('108.0 Hz'); expect(said(store)).toContain('100.0 Hz')
  act(store, tick)
  expect(said(store)).not.toContain('Correction just made')
})

test('a small drift is within tolerance', () => {
  const text = said(running({ type: 'disturb', cep: 2.5 }, tick, tick))
  expect(text).toContain('within tolerance'); expect(text).toContain('2.5°')
})

test('a drift outside tolerance that is not yet corrected is announced', () => {
  const text = said(ready({ type: 'disturb', cep: 20 }))
  expect(text).toContain('outside'); expect(text).toContain('20.0°')
})

test('running normally', () => {
  expect(said(running(tick))).toContain('Running normally')
})

test('ready says how to start', () => {
  expect(said(ready())).toContain('Start experiment')
})

test('calibrating says so', () => {
  expect(said(experimental({ type: 'connect' }))).toContain('Calibrating')
})

test('polarization above 60°', () => {
  const [first] = explain(design({ pol: 75 }).get())
  expect(first!.text).toContain('75°')
  expect(said(design({ pol: 60 }))).not.toContain('Polarization')
})

test('tuning: the share of the best response and its wavelength, tuned from 95 %', () => {
  const away = said(design({}))
  expect(away).toContain("The laser is at 77 % of this antenna's best response, which is at or beyond 1800 nm.")
  expect(away).not.toContain('tuned')
  expect(said(design({ length: 140 }))).toMatch(/The laser is at (99|100) % of this antenna's best response, which is at 1\d\d\d nm\. The antenna is tuned\./)
})

test('no tuning sentence where there is no response at all to compare with', () => {
  const store = design({})
  const none = { ...store.get().design, pol: 90 }
  store.set({ design: none })
  expect(said(store)).not.toMatch(/NaN|undefined/)
})

test('gap effect below 10 nm and above 30 nm', () => {
  expect(said(design({ gap: 6 }))).toContain('6.0 nm gap')
  expect(said(design({ gap: 40 }))).toContain('40.0 nm gap')
  expect(said(design({ gap: 20 }))).toContain('narrower gap')
})

test('wear is stated as hypothetical', () => {
  const text = said(design({}, 40))
  expect(text).toContain('40%'); expect(text).toContain('hypothetical')
})

test('1 to 3 sentences, no NaN, for every corner of the ranges', () => {
  const keys = ['gap', 'radius', 'pol', 'energy', 'duration', 'lambda', 'wear'] as const
  for (let mask = 0; mask < 2 ** keys.length; mask++) {
    const corner = Object.fromEntries(keys.map((k, i) => [k, mask & (1 << i) ? RANGES[k].max : RANGES[k].min])) as Record<(typeof keys)[number], number>
    const { wear, ...d } = corner
    const sentences = explain(design(d, wear).get())
    expect(sentences.length).toBeGreaterThanOrEqual(1); expect(sentences.length).toBeLessThanOrEqual(3)
    expect(sentences.map((s) => s.text).join(' ')).not.toMatch(/NaN|undefined|Infinity/)
  }
  const store = experimental()
  for (const a of [{ type: 'connect' }, tick, { type: 'disturb', loss: 20, cep: 30, ceo: 5 }, { type: 'start' }, tick, tick, { type: 'disturb', loss: 100 }, tick] as Action[]) {
    act(store, a)
    const sentences = explain(store.get())
    expect(sentences.length).toBeGreaterThanOrEqual(1); expect(sentences.length).toBeLessThanOrEqual(3)
    expect(sentences.map((s) => s.text).join(' ')).not.toMatch(/NaN|undefined|Infinity/)
  }
})

test('glossary: exactly the 18 terms of spec 5.8, with meaning, reason and existing sources', () => {
  expect(GLOSSARY.map((t) => t.term)).toEqual(['nanoantenna', 'bow-tie', 'gap', 'plasmon', 'field enhancement', 'resonance', 'few-cycle pulse', 'CEP', 'CEO',
    'polarization', 'photocurrent', 'calibration', 'sensitivity', 'Safe Pause', 'digital model', 'digital twin', 'FDTD', 'Fowler-Nordheim'])
  expect(new Set(GLOSSARY.map((t) => t.id)).size).toBe(18)
  for (const t of GLOSSARY) {
    expect(t.meaning.trim(), t.id).toBeTruthy(); expect(t.why.trim(), t.id).toBeTruthy()
    if (t.source) expect(existsSync(`Articles/${t.source}`), t.source).toBe(true)
  }
})

test('withTerms marks the first occurrence of each term only, whole words, and loses no text', () => {
  const text = 'The gap sets the resonance. A smaller gap changes the Field enhancement; agape is not one.'
  const parts = withTerms(text)
  expect(parts.map((p) => (typeof p === 'string' ? p : p.text)).join('')).toBe(text)
  expect(parts.filter((p) => typeof p !== 'string').map((p) => [(p as { term: { id: string } }).term.id, (p as { text: string }).text]))
    .toEqual([['gap', 'gap'], ['resonance', 'resonance'], ['field-enhancement', 'Field enhancement']])
  expect(withTerms('Nothing here.')).toEqual(['Nothing here.'])
  expect(withTerms('Two nanoantennas').some((p) => typeof p !== 'string' && p.term.id === 'nanoantenna')).toBe(true)
})

test('a drift kept by a wide tolerance is not a calibration problem', () => {
  const text = said(running({ type: 'controls', patch: { tolCep: 45 } }, { type: 'disturb', cep: 40 }, tick))
  expect(text).toContain('within tolerance'); expect(text).not.toContain('Calibration needed')
})

test('Modeling always gives at least two sentences', () => {
  expect(explain(design({}).get()).length).toBeGreaterThanOrEqual(2)
})

test('explain: 10 fs at 1177 nm mentions 2.5 optical cycles', () => {
  const text = said(design({}))
  expect(text).toContain('2.5 optical cycles'); expect(text).toContain('0.087 %')
})

test('explain: beyond the range of the law only when the field is that high', () => {
  expect(said(design({}))).toContain('beyond the range where this simple law is reliable')
  expect(said(design({ gap: 40 }))).not.toContain('beyond the range')
})

test('explain: wear 20 at a 6 nm gap mentions that wear raises the phase signal; at default it does not', () => {
  const raised = 'At this setting wear raises the phase signal. It depends on how the half-cycles balance, as Yang 2020 also cautions.'
  expect(said(design({ gap: 6 }, 20))).toContain(raised)
  expect(said(design({}, 20))).not.toContain('wear raises')
  expect(said(design({}))).not.toContain('wear raises')
})

test('glossary: Fowler-Nordheim describes the law now in use', () => {
  const term = GLOSSARY.find((t) => t.id === 'fowler-nordheim')!
  expect(`${term.meaning} ${term.why}`).not.toMatch(/sixth-power/)
  expect(term.why).toContain('local field'); expect(term.source).toContain('feild electron emission theory.pdf')
})
