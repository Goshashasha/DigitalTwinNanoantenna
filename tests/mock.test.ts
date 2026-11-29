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

test('at zero drift and equal sensitivities the difference is at most 0.015', () => {
  const s = ready()
  for (const t of times) expect(Math.abs(measuredCurrent(r, s, t)! - predictedCurrent(r, s, t))).toBeLessThanOrEqual(0.015 + 1e-12)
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
    expect(predictedCurrent(r, s, t)).toBeCloseTo(r.response * Math.cos((2 * Math.PI * 120 * t) / 1000 + 30 * rad), 10)
    expect(measuredCurrent(r, s, t)).toBeCloseTo(r.response * 0.9 * Math.cos((2 * Math.PI * 128 * t) / 1000 + 50 * rad) + 0.015 * Math.sin(t * 17), 10)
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
