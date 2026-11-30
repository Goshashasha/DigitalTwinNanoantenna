import { expect, test } from 'vitest'
import { measuredCurrent, predictedCurrent, residualPct } from '../src/adapters/mock'
import { computeProxy } from '../src/physics/proxy'
import { DEFAULT_DESIGN } from '../src/physics/types'
import { createRecord, createSession, reduce, type Action, type Session } from '../src/twin/session'

const run = (s: Session, ...actions: Action[]) => actions.reduce((x, a) => reduce(x, a, 'now'), s)
const r = computeProxy(DEFAULT_DESIGN, { wear: 0, pulses: 9 })
const fresh = () => createSession(createRecord('ANT-001', DEFAULT_DESIGN))
const ready = () => run(fresh(), { type: 'connect' }, { type: 'tick' })
const times = Array.from({ length: 401 }, (_, i) => i / 10)
const A = r.emissionSummary.cepAmplitude

test('mock: difference at zero drift at most 0.015 * cepAmplitude', () => {
  const s = ready()
  for (const t of times) expect(Math.abs(measuredCurrent(r, s, t)! - predictedCurrent(r, s, t))).toBeLessThanOrEqual(0.015 * A * (1 + 1e-12))
})

test('the residual is relative to the signal: a 30 fs pulse does not read 100 %', () => {
  const long = computeProxy({ ...DEFAULT_DESIGN, duration: 30 }, { wear: 0, pulses: 9 })
  expect(long.emissionSummary.cepAmplitude).toBeLessThan(1e-6)
  expect(residualPct(long, ready())!).toBeLessThan(5)
  expect(residualPct(long, ready())!).toBeCloseTo(residualPct(r, ready())!, 6)
})

test('measured current is null outside ready and running', () => {
  const calibrating = run(fresh(), { type: 'connect' })
  const paused = run(ready(), { type: 'disturb', loss: 90 }, { type: 'start' })
  expect(paused.status).toBe('safe-pause')
  for (const s of [fresh(), calibrating, paused]) {
    expect(measuredCurrent(r, s, 3)).toBeNull()
    expect(residualPct(r, s)).toBeNull()
  }
  expect(measuredCurrent(r, run(ready(), { type: 'start' }), 3)).not.toBeNull()
})

test('formulas equal README section 6', () => {
  const s = run(ready(), { type: 'controls', patch: { targetCep: 30, targetCeo: 120 } }, { type: 'disturb', cep: 20, ceo: 8, loss: 10 })
  const rad = Math.PI / 180
  for (const t of [0, 1.3, 7.9, 40]) {
    expect(predictedCurrent(r, s, t)).toBeCloseTo(A * Math.cos((2 * Math.PI * 120 * t) / 1000 + 30 * rad), 10)
    expect(measuredCurrent(r, s, t)).toBeCloseTo(A * 0.9 * Math.cos((2 * Math.PI * 128 * t) / 1000 + 50 * rad) + 0.015 * A * Math.sin(t * 17), 10)
  }
})

test('residual is small at rest, grows with loss and stays finite at zero sensitivity', () => {
  expect(residualPct(r, ready())!).toBeLessThan(5)
  expect(residualPct(r, run(ready(), { type: 'disturb', loss: 20 }))!).toBeGreaterThan(15)
  const dead = run(ready(), { type: 'disturb', loss: 100 })
  expect(Number.isFinite(residualPct(r, dead)!)).toBe(true)
  const zeroReference: Session = { ...dead, record: { ...dead.record, refSensitivity: 0 } }
  expect(Number.isFinite(residualPct(r, zeroReference)!)).toBe(true)
})
