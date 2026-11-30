import { expect, test } from 'vitest'
import { DEFAULT_DESIGN } from '../src/physics/types'
import { benchPresets, type PresetId } from '../src/twin/bench'
import { createRecord, createSession, degradation, deviations, reduce, type Action, type Controls, type Session } from '../src/twin/session'

const run = (s: Session, ...actions: Action[]) => actions.reduce((x, a) => reduce(x, a, 'now'), s)
const ready = (patch: Partial<Controls> = {}) =>
  run(createSession(createRecord('ANT-001', DEFAULT_DESIGN)), { type: 'controls', patch }, { type: 'connect' }, { type: 'tick' })
const apply = (s: Session, id: PresetId) => run(s, benchPresets(s)[id].action)

test.each([{}, { tolCep: 45, tolCeo: 20 }, { tolCep: 1, tolCeo: 0.1 }])('phase and frequency presets follow the tolerances %o', (patch) => {
  const s = ready(patch)
  const { tolCep, tolCeo } = s.record.controls
  const small = deviations(apply(s, 'small-phase')).cep
  expect(small).toBeCloseTo(tolCep / 2, 8); expect(Math.abs(small)).toBeLessThan(tolCep)
  expect(deviations(apply(s, 'large-phase')).cep).toBeCloseTo(Math.min(4 * tolCep, 120), 8)
  expect(deviations(apply(s, 'frequency')).ceo).toBeCloseTo(Math.min(4 * tolCeo, 30), 8)
})

test.each([{}, { warn: 40, critical: 41 }, { warn: 80, critical: 100 }])('wear presets follow the thresholds %o', (patch) => {
  const s = ready(patch)
  const { warn, critical } = s.record.controls
  expect(degradation(apply(s, 'slight-wear'))).toBeCloseTo((warn + critical) / 2, 8)
  expect(degradation(apply(s, 'severe-wear'))).toBeCloseTo(Math.min(critical + 5, 100), 8)
})

test('wear presets are disabled with a reason when already past', () => {
  const slight = apply(ready(), 'slight-wear')
  expect(benchPresets(slight)['slight-wear'].disabled).toBeTruthy()
  expect(benchPresets(slight)['severe-wear'].disabled).toBeUndefined()
  expect(benchPresets(apply(slight, 'severe-wear'))['severe-wear'].disabled).toBeTruthy()
})

test('all presets are disabled unless ready or running', () => {
  const disconnected = createSession(createRecord('ANT-001', DEFAULT_DESIGN))
  for (const p of Object.values(benchPresets(disconnected))) expect(p.disabled).toBe('Connect the antenna first')
  for (const p of Object.values(benchPresets(ready()))) expect(p.disabled).toBeUndefined()
  for (const p of Object.values(benchPresets(run(ready(), { type: 'start' })))) expect(p.disabled).toBeUndefined()
})

test('the same preset twice gives the same deviation', () => {
  for (const id of ['small-phase', 'large-phase', 'frequency'] as const) {
    const once = apply(ready(), id)
    expect(deviations(apply(once, id))).toEqual(deviations(once))
  }
})

test('presets carry their names', () => {
  expect(Object.values(benchPresets(ready())).map((p) => p.label))
    .toEqual(['Small phase drift', 'Large phase drift', 'Frequency drift', 'Slight wear', 'Severe wear'])
})

test('in Safe Pause the bench asks for a service', () => {
  const paused = run(ready(), { type: 'start' }, { type: 'disturb', loss: 35 }, { type: 'tick' })
  for (const p of Object.values(benchPresets(paused))) expect(p.disabled).toBe('Service the antenna first')
})
