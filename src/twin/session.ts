// Experimental state machine. Pure: the clock is passed in, nothing is mutated.
import type { Design } from '../physics/types'

export type Status = 'disconnected' | 'calibrating' | 'ready' | 'running' | 'safe-pause'
export type EventKind = 'connect' | 'calibration' | 'start' | 'stop' | 'correction' | 'warning' | 'safe-pause' | 'service' | 'disturbance' | 'info'

export interface TwinEvent {
  time: string; kind: EventKind; text: string
  before?: string; target?: string; command?: string; after?: string
  sensitivity: number; provenance: 'mock'
}
export interface Controls {
  targetCep: number; targetCeo: number; tolCep: number; tolCeo: number
  warn: number; critical: number; interval: number
}
export interface AssetRecord {
  id: string; design: Design; sensitivity: number; refSensitivity: number
  safePause: boolean; warned: boolean; totalPulses: number; corrections: number; controls: Controls
  history: { time: string; event: 'calibration' | 'service'; sensitivity: number; provenance: 'mock' }[]
  events: TwinEvent[] // newest first, max 100
}
export interface Session {
  record: AssetRecord; status: Status; autoCalibrating: boolean; calibrationRequested: boolean
  actualCep: number; actualCeo: number; elapsed: number; lastCalibration: number; lastDisturbance: number | null
  lastCorrection: number | null // elapsed second of the latest correction
}
export type Action =
  | { type: 'connect' | 'start' | 'stop' | 'calibrate' | 'service' | 'tick' }
  | { type: 'disturb'; cep?: number; ceo?: number; loss?: number }
  | { type: 'controls'; patch: Partial<Controls> }

export const DEFAULT_CONTROLS: Controls = { targetCep: 0, targetCeo: 100, tolCep: 5, tolCeo: 1, warn: 15, critical: 30, interval: 20 }
const MAX_EVENTS = 100
const MAX_HISTORY = 500 // about three hours of 20 s calibrations
const RECALIBRATE_BEYOND = 5 // points of sensitivity away from the reference

export function createRecord(id: string, design: Design): AssetRecord {
  return {
    id, design: { ...design }, sensitivity: 100, refSensitivity: 100, safePause: false, warned: false,
    totalPulses: 0, corrections: 0, controls: { ...DEFAULT_CONTROLS }, history: [], events: [],
  }
}

export function createSession(record: AssetRecord): Session {
  return {
    record, status: record.safePause ? 'safe-pause' : 'disconnected', autoCalibrating: false, calibrationRequested: false,
    actualCep: wrap(record.controls.targetCep), actualCeo: record.controls.targetCeo, elapsed: 0, lastCalibration: 0, lastDisturbance: null, lastCorrection: null,
  }
}

export const wrap = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180
export const degradation = (s: Session) => 100 - s.record.sensitivity
export const deviations = (s: Session) => ({
  cep: wrap(s.actualCep - s.record.controls.targetCep),
  ceo: s.actualCeo - s.record.controls.targetCeo,
})

export function reduce(s: Session, a: Action, now: string): Session {
  if (a.type === 'controls') return setControls(s, a.patch)
  switch (s.status) {
    case 'disconnected': {
      if (a.type !== 'connect') return s
      const { targetCep, targetCeo } = s.record.controls
      const connected: Session = { ...s, status: 'calibrating', actualCep: wrap(targetCep), actualCeo: targetCeo }
      return log(connected, now, 'connect', 'Mock instruments connected')
    }
    case 'calibrating': {
      if (a.type !== 'tick') return s
      const done = calibrate(s, now)
      return done.status === 'safe-pause' ? done : { ...done, status: 'ready' }
    }
    case 'ready': {
      if (a.type === 'start') {
        const checked = healthCheck(s, now)
        return checked.status === 'safe-pause' ? checked : log({ ...checked, status: 'running' }, now, 'start', 'Experiment started')
      }
      if (a.type === 'calibrate') return { ...s, status: 'calibrating' }
      return a.type === 'disturb' ? disturb(s, a, now) : s
    }
    case 'running': {
      if (a.type === 'stop')
        return log({ ...s, status: 'ready', autoCalibrating: false, calibrationRequested: false }, now, 'stop', 'Experiment stopped')
      if (a.type === 'calibrate') return { ...s, calibrationRequested: true }
      if (a.type === 'tick') return runningTick(s, now)
      return a.type === 'disturb' ? disturb(s, a, now) : s
    }
    case 'safe-pause': {
      if (a.type !== 'service') return s
      const record: AssetRecord = {
        ...s.record, sensitivity: 100, refSensitivity: 100, safePause: false, warned: false,
        history: [...s.record.history, { time: now, event: 'service' as const, sensitivity: 100, provenance: 'mock' as const }].slice(-MAX_HISTORY),
      }
      return log({ ...s, record, status: 'calibrating' }, now, 'service', 'Mock service performed: sensitivity restored to 100%')
    }
  }
}

function log(s: Session, now: string, kind: EventKind, text: string, extra: Partial<TwinEvent> = {}): Session {
  const event: TwinEvent = { time: now, kind, text, ...extra, sensitivity: s.record.sensitivity, provenance: 'mock' }
  return { ...s, record: { ...s.record, events: [event, ...s.record.events].slice(0, MAX_EVENTS) } }
}

function healthCheck(s: Session, now: string): Session {
  const d = degradation(s)
  const { warn, critical } = s.record.controls
  if (d >= critical) {
    const paused: Session = { ...s, status: 'safe-pause', autoCalibrating: false, calibrationRequested: false, record: { ...s.record, safePause: true } }
    const requested = log(paused, now, 'safe-pause', `Safe Pause: laser stop requested, degradation ${percent(d)} reached the critical threshold ${critical}%. Correction disabled.`)
    return log(requested, now, 'safe-pause', 'Laser stop confirmed by mock')
  }
  if (d >= warn && !s.record.warned)
    return log({ ...s, record: { ...s.record, warned: true } }, now, 'warning', `Service recommended: degradation ${percent(d)} reached ${warn}%`)
  if (d < warn && s.record.warned) return { ...s, record: { ...s.record, warned: false } }
  return s
}

function calibrate(s: Session, now: string): Session {
  const { sensitivity } = s.record
  const record: AssetRecord = {
    ...s.record, refSensitivity: sensitivity,
    history: [...s.record.history, { time: now, event: 'calibration' as const, sensitivity, provenance: 'mock' as const }].slice(-MAX_HISTORY),
  }
  const done = log({ ...s, record, lastCalibration: s.elapsed, calibrationRequested: false }, now, 'calibration',
    `Mock calibration complete: reference sensitivity ${percent(sensitivity)}`)
  return healthCheck(done, now)
}

function runningTick(s: Session, now: string): Session {
  const record = { ...s.record, totalPulses: s.record.totalPulses + s.record.design.rep * 1e6 }
  const checked = healthCheck({ ...s, record, elapsed: s.elapsed + 1, autoCalibrating: false }, now)
  if (checked.status === 'safe-pause') return checked
  const due = checked.calibrationRequested
    || checked.elapsed - checked.lastCalibration >= checked.record.controls.interval
    || Math.abs(checked.record.sensitivity - checked.record.refSensitivity) > RECALIBRATE_BEYOND
  // never correct on the tick that calibrates
  return due ? { ...calibrate(checked, now), autoCalibrating: true } : correct(checked, now)
}

function correct(s: Session, now: string): Session {
  const d = deviations(s)
  const { tolCep, tolCeo, targetCep, targetCeo } = s.record.controls
  if (Math.abs(d.cep) <= tolCep && Math.abs(d.ceo) <= tolCeo) return s
  const moved = [
    { name: 'CEP', dev: d.cep, unit: '°', before: s.actualCep, target: targetCep },
    { name: 'CEO', dev: d.ceo, unit: ' Hz', before: s.actualCeo, target: targetCeo },
  ].filter((q) => Math.abs(q.dev) > 1e-9)
  const list = (value: (q: (typeof moved)[number]) => number) => moved.map((q) => `${value(q).toFixed(1)}${q.unit}`).join(', ')
  const corrected: Session = {
    ...s, actualCep: wrap(targetCep), actualCeo: targetCeo, lastCorrection: s.elapsed, record: { ...s.record, corrections: s.record.corrections + 1 },
  }
  return log(corrected, now, 'correction', `Mock laser correction: ${moved.map((q) => `${q.name} deviation ${q.dev.toFixed(1)}${q.unit}`).join(', ')}`, {
    before: list((q) => q.before),
    target: list((q) => q.target),
    command: `Set ${moved.map((q) => `${q.name} to ${q.target.toFixed(1)}${q.unit}`).join(' and ')}`,
    after: list((q) => q.target),
  })
}

function disturb(s: Session, a: { cep?: number; ceo?: number; loss?: number }, now: string): Session {
  const { targetCep, targetCeo } = s.record.controls
  const sensitivity = Math.min(100, Math.max(0, s.record.sensitivity - (a.loss ?? 0)))
  const next: Session = {
    ...s, record: { ...s.record, sensitivity }, lastDisturbance: s.elapsed,
    actualCep: a.cep === undefined ? s.actualCep : wrap(targetCep + a.cep),
    actualCeo: a.ceo === undefined ? s.actualCeo : targetCeo + a.ceo,
  }
  const parts = [
    a.cep !== undefined && `CEP ${a.cep.toFixed(1)}° from target`,
    a.ceo !== undefined && `CEO ${a.ceo.toFixed(1)} Hz from target`,
    a.loss !== undefined && `sensitivity loss ${percent(a.loss)}`,
  ].filter(Boolean)
  return log(next, now, 'disturbance', `Test bench: ${parts.join(', ')}`)
}

/** Keeps warn below critical by moving the bound that was not edited. */
function setControls(s: Session, patch: Partial<Controls>): Session {
  const controls = { ...s.record.controls, ...patch }
  if (controls.warn >= controls.critical) {
    if (patch.critical !== undefined && patch.warn === undefined) controls.warn = controls.critical - 1
    else controls.critical = controls.warn + 1
  }
  return { ...s, record: { ...s.record, controls } }
}

const percent = (v: number) => `${Math.round(v * 10) / 10}%`
