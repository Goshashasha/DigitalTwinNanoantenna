// localStorage records and design files. Everything read from outside is validated field by field.
import { DEFAULT_DESIGN, DEFAULT_SCENARIO, RANGES, type Design, type Metal, type Scenario } from '../physics/types'
import type { FoldId, PanelId, TutorialId } from '../state'
import { createRecord, type AssetRecord, type Controls, type EventKind } from '../twin/session'

export type Parsed<T> = { ok: true; value: T } | { ok: false; reason: string }
export interface UiPrefs { design: Design; scenario: Scenario; panel: PanelId | null; folded: FoldId[]; tutorialsDone: TutorialId[]; moreOpen: string[]; introSeen: boolean }

const ASSETS = 'phz-assets-v2' // 'phz-assets-v1' belongs to the first prototype: never read, never removed
const PREFS = 'phz-prefs-v1'
const PANELS: unknown[] = ['tutorial', 'numbers', 'log', 'help', null] satisfies (PanelId | null)[]
const FOLDS: FoldId[] = ['loop', 'settings', 'scene', 'charts']
const TUTORIALS: TutorialId[] = ['basics', 'tune', 'drift', 'ageing']
const METALS: Metal[] = ['Au', 'Ag', 'Cu', 'Al']
const KINDS: EventKind[] = ['connect', 'calibration', 'start', 'stop', 'correction', 'warning', 'safe-pause', 'service', 'disturbance', 'info']

type Obj = Record<string, unknown>
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x)
const num = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && v >= min && v <= max // false for NaN
const pct = (v: unknown) => num(v, 0, 100)
const refuse = (reason: string) => ({ ok: false as const, reason })

/** Copies the listed numbers, or returns the reason naming the first one out of range. */
function numbers<K extends keyof typeof RANGES>(x: unknown, keys: readonly K[], path: string): Parsed<Record<K, number>> {
  if (!isObj(x)) return refuse(`${path} is missing or is not an object`)
  const value = {} as Record<K, number>
  for (const key of keys) {
    const { min, max, unit } = RANGES[key]
    const v = x[key]
    if (!num(v, min, max)) return refuse(`${path}.${key} must be a number between ${min} and ${max}${unit && ` ${unit}`}`)
    value[key] = v
  }
  return { ok: true, value }
}

function checkDesign(x: unknown): Parsed<Design> {
  const checked = numbers(x, ['gap', 'length', 'radius', 'lambda', 'duration', 'energy', 'cep', 'pol', 'rep'], 'design')
  if (!checked.ok) return checked
  // records and design files of stage A have no thickness, those of stages A and B no index
  const { thickness, index } = DEFAULT_DESIGN
  const later = numbers({ thickness, index, ...(x as Obj) }, ['thickness', 'index'], 'design')
  if (!later.ok) return later
  const material = (x as Obj).material as Metal
  if (!METALS.includes(material)) return refuse(`design.material must be one of ${METALS.join(', ')}`)
  return { ok: true, value: { ...checked.value, ...later.value, material } }
}

export function parseDesign(x: unknown): Parsed<{ design: Design; scenario: Scenario }> {
  if (!isObj(x)) return refuse('Not a design file: expected an object with a design field')
  if ('sensitivity' in x || 'safePause' in x || 'health' in x) return refuse('This file is an antenna record, not a design file')
  const design = checkDesign(x.design)
  if (!design.ok) return design
  const scenario = x.scenario
  if (!isObj(scenario)) return refuse('scenario is missing or is not an object')
  const wear = numbers(scenario, ['wear'], 'scenario')
  if (!wear.ok) return wear
  // the file holds the pulse count, the application its log10
  const count = scenario.pulses
  if (!num(count, 1, 1e14)) return refuse('scenario.pulses must be a pulse count between 1 and 1e14')
  const pulses = Math.round(Math.log10(count) * 1e9) / 1e9
  return { ok: true, value: { design: design.value, scenario: { wear: wear.value.wear, pulses } } }
}

export const designFile = (d: Design, s: Scenario) =>
  ({ design: { ...d }, scenario: { wear: s.wear, pulses: 10 ** s.pulses }, prototype: true })

const isHistory = (e: unknown) => isObj(e) && typeof e.time === 'string' && (e.event === 'calibration' || e.event === 'service')
  && pct(e.sensitivity) && e.provenance === 'mock'
const isEvent = (e: unknown) => isObj(e) && typeof e.time === 'string' && KINDS.includes(e.kind as EventKind) && typeof e.text === 'string'
  && pct(e.sensitivity) && e.provenance === 'mock'
  && ['before', 'target', 'command', 'after'].every((k) => e[k] === undefined || typeof e[k] === 'string')

/** A damaged log entry is dropped; a damaged state field refuses the whole record. */
export function parseRecord(x: unknown): Parsed<AssetRecord> {
  if (!isObj(x)) return refuse('record is not an object')
  const { id, sensitivity, refSensitivity, safePause, warned, totalPulses, corrections, history, events } = x
  if (typeof id !== 'string' || !/^ANT-\d+$/.test(id)) return refuse('id must look like ANT-001')
  const design = checkDesign(x.design)
  if (!design.ok) return design
  if (!pct(sensitivity)) return refuse('sensitivity must be a number between 0 and 100')
  if (!pct(refSensitivity)) return refuse('refSensitivity must be a number between 0 and 100')
  if (typeof safePause !== 'boolean') return refuse('safePause must be true or false')
  if (typeof warned !== 'boolean') return refuse('warned must be true or false')
  if (!num(totalPulses, 0, Number.MAX_VALUE)) return refuse('totalPulses must be a positive number')
  if (!num(corrections, 0, Number.MAX_SAFE_INTEGER)) return refuse('corrections must be a positive number')
  const controls = numbers(x.controls, ['targetCep', 'targetCeo', 'tolCep', 'tolCeo', 'warn', 'critical', 'interval'], 'controls')
  if (!controls.ok) return controls
  if (controls.value.warn >= controls.value.critical) return refuse('controls.warn must be below controls.critical')
  if (!Array.isArray(history) || !Array.isArray(events)) return refuse('history and events must be lists')
  return {
    ok: true,
    value: {
      id, design: design.value, sensitivity: sensitivity as number, refSensitivity: refSensitivity as number,
      safePause, warned, totalPulses, corrections, controls: controls.value as Controls,
      history: history.filter(isHistory) as AssetRecord['history'],
      events: events.filter(isEvent).slice(0, 100) as AssetRecord['events'],
    },
  }
}

/** Stored object under key. Throws only when storage itself refuses; bad JSON reads as empty. */
function read(st: Storage, key: string): Obj {
  const text = st.getItem(key)
  try {
    const value: unknown = JSON.parse(text ?? '{}')
    return isObj(value) ? value : {}
  } catch {
    return {}
  }
}

export function loadRecords(st: Storage | null): { records: Record<string, AssetRecord>; ok: boolean } {
  const records: Record<string, AssetRecord> = {
    'ANT-001': createRecord('ANT-001', DEFAULT_DESIGN),
    'ANT-002': createRecord('ANT-002', DEFAULT_DESIGN),
  }
  if (!st) return { records, ok: false }
  try {
    for (const [id, raw] of Object.entries(read(st, ASSETS))) {
      const parsed = parseRecord(raw)
      if (parsed.ok && parsed.value.id === id) records[id] = parsed.value
    }
    st.setItem('phz-probe', '1')
    st.removeItem('phz-probe')
    return { records, ok: true }
  } catch {
    return { records, ok: false }
  }
}

/** Returns what storage now holds for this antenna, or null when it cannot be written. */
export function saveRecord(st: Storage | null, r: AssetRecord, opts: { serviced?: boolean } = {}): AssetRecord | null {
  if (r.id === 'TRAINING') return r
  if (!st) return null
  try {
    const all = read(st, ASSETS)
    const stored = parseRecord(all[r.id])
    // a Safe Pause written by another tab wins: only service lifts it
    if (stored.ok && stored.value.safePause && !r.safePause && !opts.serviced) return stored.value
    all[r.id] = r
    st.setItem(ASSETS, JSON.stringify(all))
    return r
  } catch {
    return null
  }
}

export function loadPrefs(st: Storage | null): UiPrefs {
  let raw: Obj = {}
  try { if (st) raw = read(st, PREFS) } catch { /* blocked storage: defaults */ }
  const design = checkDesign(raw.design)
  const scenario = numbers(raw.scenario, ['wear', 'pulses'], 'scenario')
  const folded: unknown[] = Array.isArray(raw.folded) ? raw.folded : []
  const done: unknown[] = Array.isArray(raw.tutorialsDone) ? raw.tutorialsDone : []
  return {
    panel: PANELS.includes(raw.panel) ? (raw.panel as PanelId | null) : 'tutorial',
    folded: FOLDS.filter((id) => folded.includes(id)),
    tutorialsDone: TUTORIALS.filter((id) => done.includes(id)),
    design: design.ok ? design.value : { ...DEFAULT_DESIGN },
    scenario: scenario.ok ? scenario.value : { ...DEFAULT_SCENARIO },
    moreOpen: Array.isArray(raw.moreOpen) ? raw.moreOpen.filter((v): v is string => typeof v === 'string') : [],
    introSeen: raw.introSeen === true,
  }
}

export function savePrefs(st: Storage | null, p: UiPrefs): void {
  try { st?.setItem(PREFS, JSON.stringify(p)) } catch { /* nothing to do: the shell already says nothing is saved */ }
}

export function nextAssetId(ids: string[]): string {
  const last = Math.max(0, ...ids.map((id) => Number(/^ANT-(\d+)$/.exec(id)?.[1] ?? 0)))
  return `ANT-${String(last + 1).padStart(3, '0')}`
}
