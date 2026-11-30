import { expect, test } from 'vitest'
import { DEFAULT_DESIGN } from '../src/physics/types'
import { createRecord, createSession, degradation, deviations, reduce, type Action, type Session, type Status } from '../src/twin/session'

const NOW = '2026-11-30T10:00:00.000Z'
const run = (s: Session, ...actions: Action[]) => actions.reduce((x, a) => reduce(x, a, NOW), s)
const tick: Action = { type: 'tick' }
const fresh = () => createSession(createRecord('ANT-001', DEFAULT_DESIGN))
const ready = () => run(fresh(), { type: 'connect' }, tick)
const running = () => run(ready(), { type: 'start' })
const paused = () => run(running(), { type: 'disturb', loss: 35 }, tick)
const kinds = (s: Session, kind: string) => s.record.events.filter((e) => e.kind === kind)

test('every unlisted status/action pair returns the same session object', () => {
  const sessions: Record<Status, Session> = {
    disconnected: fresh(), calibrating: run(fresh(), { type: 'connect' }), ready: ready(), running: running(), 'safe-pause': paused(),
  }
  const actions: Action[] = [{ type: 'connect' }, { type: 'start' }, { type: 'stop' }, { type: 'calibrate' }, { type: 'service' }, tick,
    { type: 'disturb', cep: 1 }, { type: 'controls', patch: { interval: 30 } }]
  const listed: Record<Status, string[]> = {
    disconnected: ['connect', 'controls'], calibrating: ['tick', 'controls'], ready: ['start', 'calibrate', 'disturb', 'controls'],
    running: ['stop', 'calibrate', 'tick', 'disturb', 'controls'], 'safe-pause': ['service', 'controls'],
  }
  for (const [status, s] of Object.entries(sessions) as [Status, Session][]) {
    expect(s.status).toBe(status)
    for (const a of actions) {
      const next = reduce(s, a, NOW)
      if (listed[status].includes(a.type)) expect(next, `${status} ${a.type}`).not.toBe(s)
      else expect(next, `${status} ${a.type}`).toBe(s)
    }
  }
})

test('connect calibrates on the next tick, then ready', () => {
  const s = run(fresh(), { type: 'connect' })
  expect(s.status).toBe('calibrating'); expect(s.record.history).toHaveLength(0)
  const r = run(s, tick)
  expect(r.status).toBe('ready')
  expect(r.record.history).toEqual([{ time: NOW, event: 'calibration', sensitivity: 100, provenance: 'mock' }])
  expect(kinds(r, 'calibration')).toHaveLength(1)
})

test('start is ignored unless ready', () => {
  const s = fresh()
  expect(run(s, { type: 'start' })).toBe(s)
  expect(running().status).toBe('running')
})

test('drift inside tolerance: no correction', () => {
  const s = run(running(), { type: 'disturb', cep: 4 }, tick)
  expect(s.record.corrections).toBe(0); expect(deviations(s).cep).toBeCloseTo(4, 10)
})

test('drift outside tolerance: corrected and logged', () => {
  const s = run(running(), { type: 'disturb', ceo: 8 }, tick)
  expect(s.record.corrections).toBe(1); expect(deviations(s)).toEqual({ cep: 0, ceo: 0 })
  const [e] = kinds(s, 'correction')
  expect(e).toMatchObject({ before: '108.0 Hz', target: '100.0 Hz', after: '100.0 Hz', time: NOW, provenance: 'mock', sensitivity: 100 })
  expect(e!.command).toBeTruthy()
})

test('wrapped phase: target 170, disturb +20 gives deviation 20', () => {
  const s = run(ready(), { type: 'controls', patch: { targetCep: 170 } }, { type: 'disturb', cep: 20 })
  expect(s.actualCep).toBeCloseTo(-170, 10); expect(deviations(s).cep).toBeCloseTo(20, 10)
})

test('no correction during the calibration tick', () => {
  const first = run(running(), { type: 'disturb', loss: 6, cep: 30 }, tick)
  expect(first.autoCalibrating).toBe(true); expect(first.record.corrections).toBe(0); expect(first.record.refSensitivity).toBe(94)
  const second = run(first, tick)
  expect(second.autoCalibrating).toBe(false); expect(second.record.corrections).toBe(1)
})

test('calibration happens at the interval', () => {
  let s = running()
  for (let i = 0; i < 19; i++) s = run(s, tick)
  expect(s.record.history).toHaveLength(1)
  s = run(s, tick)
  expect(s.record.history).toHaveLength(2); expect(s.lastCalibration).toBe(20); expect(s.status).toBe('running')
})

test('manual calibration while running keeps running and happens at next tick', () => {
  const asked = run(running(), { type: 'calibrate' })
  expect(asked.status).toBe('running'); expect(asked.calibrationRequested).toBe(true); expect(asked.record.history).toHaveLength(1)
  const done = run(asked, tick)
  expect(done.status).toBe('running'); expect(done.calibrationRequested).toBe(false); expect(done.record.history).toHaveLength(2)
})

test('loss 20 warns once and calibration stores 80', () => {
  const s = run(running(), { type: 'disturb', loss: 20 }, tick, tick, { type: 'calibrate' }, tick)
  expect(kinds(s, 'warning')).toHaveLength(1)
  expect(s.record.refSensitivity).toBe(80); expect(degradation(s)).toBe(20); expect(s.record.history.at(-1)!.sensitivity).toBe(80)
})

test('loss 35 while running → safe-pause, record.safePause true, two stop events, no correction', () => {
  const s = run(running(), { type: 'disturb', loss: 35, cep: 40 }, tick)
  expect(s.status).toBe('safe-pause'); expect(s.record.safePause).toBe(true); expect(s.record.corrections).toBe(0)
  // newest first
  expect(kinds(s, 'safe-pause').map((e) => e.text)).toEqual([expect.stringContaining('stop confirmed by mock'), expect.stringContaining('stop requested')])
})

test('loss applied at ready is caught by start', () => {
  const s = run(ready(), { type: 'disturb', loss: 35 })
  expect(s.status).toBe('ready'); expect(s.record.sensitivity).toBe(65)
  expect(run(s, { type: 'start' }).status).toBe('safe-pause')
})

test('safe pause survives connect, calibrate, start, controls and createSession(record)', () => {
  const s = run(paused(), { type: 'connect' }, { type: 'calibrate' }, { type: 'start' }, tick, { type: 'controls', patch: { interval: 60 } })
  expect(s.status).toBe('safe-pause'); expect(s.record.safePause).toBe(true); expect(s.record.sensitivity).toBe(65)
  expect(createSession(s.record).status).toBe('safe-pause')
})

test('raising the critical threshold does not leave safe pause', () => {
  const s = run(paused(), { type: 'controls', patch: { critical: 90 } }, tick)
  expect(s.status).toBe('safe-pause'); expect(s.record.safePause).toBe(true)
})

test('only service leaves safe pause, then calibrating → ready, never running by itself', () => {
  const serviced = run(paused(), { type: 'service' })
  expect(serviced.status).toBe('calibrating')
  expect(serviced.record).toMatchObject({ sensitivity: 100, refSensitivity: 100, safePause: false, warned: false })
  expect(serviced.record.history.at(-1)!.event).toBe('service')
  expect(run(serviced, tick, tick, tick).status).toBe('ready')
})

test('pulses accumulate only while running', () => {
  expect(run(ready(), tick, tick).record.totalPulses).toBe(0)
  expect(run(running(), tick, tick).record.totalPulses).toBe(1.56e8)
  expect(run(running(), tick, { type: 'stop' }, tick).record.totalPulses).toBe(7.8e7)
})

test('events are capped at 100, newest first', () => {
  let s = ready()
  for (let i = 0; i < 120; i++) s = reduce(s, { type: 'disturb', cep: 1 }, `t${i}`)
  expect(s.record.events).toHaveLength(100)
  expect(s.record.events[0]!.time).toBe('t119'); expect(s.record.events[99]!.time).toBe('t20')
})

test('warn >= critical is repaired', () => {
  const a = run(fresh(), { type: 'controls', patch: { warn: 40 } })
  expect(a.record.controls).toMatchObject({ warn: 40, critical: 41 })
  const b = run(fresh(), { type: 'controls', patch: { critical: 10 } })
  expect(b.record.controls).toMatchObject({ warn: 9, critical: 10 })
})

test('a tick on a new session never finishes a calibration started on another one', () => {
  const calibrating = run(fresh(), { type: 'connect' })
  const other = createSession(createRecord('ANT-002', DEFAULT_DESIGN))
  expect(reduce(other, tick, NOW)).toBe(other)
  expect(createSession(calibrating.record).status).toBe('disconnected')
})

test('reduce does not mutate its input', () => {
  const s = running()
  const copy = structuredClone(s)
  run(s, { type: 'disturb', loss: 50, cep: 30 }, tick, { type: 'service' })
  expect(s).toEqual(copy)
})

test('the history is capped at 500, newest kept', () => {
  let s = run(ready(), { type: 'start' })
  for (let i = 0; i < 600; i++) s = run(s, { type: 'calibrate' }, tick)
  expect(s.record.history).toHaveLength(500)
  expect(run(s, { type: 'disturb', loss: 1 }, { type: 'calibrate' }, tick).record.history.at(-1)!.sensitivity).toBe(99)
})
