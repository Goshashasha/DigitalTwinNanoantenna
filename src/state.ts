// Application state. Views subscribe and update in place.
import { computeProxy } from './physics/proxy'
import type { Design, FieldLayer, PhysicsResult, Scenario } from './physics/types'
import { loadPrefs, loadRecords, nextAssetId, parseRecord, savePrefs, saveRecord } from './storage/records'
import { createRecord, createSession, reduce, type Action, type AssetRecord, type Session } from './twin/session'

export type Mode = 'modeling' | 'experimental'
export type StepId = 'laser' | 'antenna' | 'current' | 'twin' | 'decision'
export type ModelChart = 'pulse' | 'cep' | 'spectrum' | 'ageing' | 'map'
export type ExpChart = 'live' | 'history'
export interface AppState {
  mode: Mode; design: Design; scenario: Scenario; pinned: { design: Design; scenario: Scenario } | null
  selected: Record<Mode, StepId>; timeFs: number; playing: boolean
  view: { kind: 'shape' | 'field' | 'charges'; layer: FieldLayer; camera: 'perspective' | 'top' | 'gap' }
  chart: { modeling: ModelChart; experimental: ExpChart }; session: Session; records: Record<string, AssetRecord>
  moreOpen: string[]; introSeen: boolean; introOpen: boolean; mission: MissionProgress | null; notice: string | null; storageOk: boolean
}
export interface MissionProgress {
  id: 'tune' | 'drift' | 'ageing'; step: number; baseline: { corrections: number; elapsed: number }
  saved: { design: Design; scenario: Scenario; assetId: string }; finished: boolean
}
export interface Store {
  get(): AppState; set(patch: Partial<AppState>): void; dispatch(a: Action): void
  subscribe(fn: (s: AppState, prev: AppState) => void): () => void
}

const OTHER_TAB = 'This antenna was changed in another tab. Connect again.'

interface Internals {
  /** Saves and returns the record to keep: the argument, or the one storage refused to overwrite. */
  save(r: AssetRecord, serviced?: boolean): AssetRecord
  stored(id: string): AssetRecord | undefined
  storedIds(): string[]
  /** True when storage holds another version of this antenna than the last one seen here. */
  changedElsewhere(r: AssetRecord): boolean
  /** The design that belongs to the user: during a mission, the one kept aside. */
  ownDesign(): { design: Design; scenario: Scenario }
}
const internals = new WeakMap<Store, Internals>()
const canonical = (r: AssetRecord) => { const p = parseRecord(r); return p.ok ? JSON.stringify(p.value) : '' }
const withRecord = (records: Record<string, AssetRecord>, r: AssetRecord) =>
  r.id === 'TRAINING' ? records : { ...records, [r.id]: r }

export function createStore(storage: Storage | null, now: () => string): Store {
  const prefs = loadPrefs(storage)
  const loaded = loadRecords(storage)
  const seen = new Map(Object.values(loaded.records).map((r) => [r.id, canonical(r)]))
  let state: AppState = {
    mode: 'modeling', design: prefs.design, scenario: prefs.scenario, pinned: null,
    selected: { modeling: 'antenna', experimental: 'antenna' }, timeFs: 0, playing: false,
    view: { kind: 'shape', layer: 'total', camera: 'perspective' },
    chart: { modeling: 'pulse', experimental: 'live' },
    session: createSession(loaded.records['ANT-001']!), records: loaded.records,
    moreOpen: prefs.moreOpen, introSeen: prefs.introSeen, introOpen: !prefs.introSeen,
    mission: null, notice: null, storageOk: loaded.ok,
  }
  const listeners = new Set<(s: AppState, prev: AppState) => void>()
  let movedOn = false // the design was edited after a mission ended, while its offer was still open
  const ownDesign = () => {
    const { design, scenario } = state.mission && !movedOn ? state.mission.saved : state
    return { design, scenario }
  }

  const store: Store = {
    get: () => state,
    set(patch) {
      const prev = state
      state = { ...state, ...patch }
      if (state.mission !== prev.mission) movedOn = false
      else if (state.mission?.finished && (state.design !== prev.design || state.scenario !== prev.scenario)) movedOn = true
      if ((['design', 'scenario', 'moreOpen', 'introSeen', 'mission'] as const).some((k) => state[k] !== prev[k]))
        savePrefs(storage, { ...ownDesign(), moreOpen: state.moreOpen, introSeen: state.introSeen })
      listeners.forEach((fn) => fn(state, prev))
    },
    dispatch(a) {
      const before = state.session
      const next = reduce(before, a, now())
      if (next === before) return
      const worthSaving = next.status !== before.status || next.record.events[0] !== before.record.events[0]
        || a.type === 'controls' || (a.type === 'tick' && next.elapsed !== before.elapsed && next.elapsed % 10 === 0)
      let session = next
      let { notice } = state
      if (worthSaving) {
        const kept = own.save(next.record, a.type === 'service')
        if (kept !== next.record) { session = createSession(kept); notice = OTHER_TAB }
      }
      store.set({ session, notice, records: withRecord(state.records, session.record) })
    },
    subscribe(fn) {
      listeners.add(fn)
      return () => void listeners.delete(fn)
    },
  }

  const own: Internals = {
    ownDesign,
    save(r, serviced) {
      const saved = saveRecord(storage, r, { serviced })
      if (!saved) {
        if (state.storageOk) store.set({ storageOk: false })
        return r
      }
      seen.set(saved.id, canonical(saved))
      return saved
    },
    stored: (id) => (state.storageOk ? loadRecords(storage).records[id] : undefined),
    storedIds: () => Object.keys(loadRecords(storage).records),
    changedElsewhere(r) {
      const version = canonical(r)
      const changed = version !== seen.get(r.id)
      seen.set(r.id, version)
      return changed
    },
  }
  internals.set(store, own)
  return store
}

const cache = new WeakMap<Design, Map<number, PhysicsResult>>()
function resultFor(design: Design, wear: number): PhysicsResult {
  const byWear = cache.get(design) ?? new Map<number, PhysicsResult>()
  cache.set(design, byWear)
  const result = byWear.get(wear) ?? computeProxy(design, { wear, pulses: 0 })
  byWear.set(wear, result)
  return result
}

/** Experimental uses the registered geometry, never the hypothetical wear. */
export const activeResult = (s: AppState) =>
  s.mode === 'experimental' ? resultFor(s.session.record.design, 0) : resultFor(s.design, s.scenario.wear)
export const pinnedResult = (s: AppState) =>
  s.mode === 'modeling' && s.pinned ? resultFor(s.pinned.design, s.pinned.scenario.wear) : null

/** Stops and saves the session about to be left. */
function park(st: Store): AssetRecord {
  st.dispatch({ type: 'stop' })
  return internals.get(st)!.save(st.get().session.record)
}

export const ownDesign = (st: Store) => internals.get(st)!.ownDesign()

/** Leaves the current antenna and opens a session on another record. */
export function openRecord(st: Store, record: AssetRecord): void {
  const parked = park(st)
  st.set({ records: withRecord(withRecord(st.get().records, parked), record), session: createSession(record) })
}

/** A switch made by hand ends a running mission; its panel still offers the earlier design. */
function leftByHand(st: Store, what: string): Partial<AppState> {
  const m = st.get().mission
  return m && !m.finished ? { mission: { ...m, finished: true }, notice: `Mission left: you changed the ${what}.` } : {}
}

export function setMode(st: Store, mode: Mode): void {
  if (st.get().mode === mode) return
  const parked = park(st)
  // the training antenna belongs to its mission: another mode shows the antenna used before it
  const { records, mission } = st.get()
  const record = parked.id === 'TRAINING' ? records[mission?.saved.assetId ?? 'ANT-001']! : parked
  st.set({
    mode, notice: null, playing: false, records: withRecord(records, record), session: createSession(record),
    ...leftByHand(st, 'mode'),
  })
}

export function selectAsset(st: Store, id: string): void {
  const { session, records } = st.get()
  if (session.status === 'calibrating' || id === session.record.id || !records[id]) return
  const parked = park(st)
  const record = internals.get(st)!.stored(id) ?? st.get().records[id]!
  st.set({
    notice: null, records: withRecord(withRecord(st.get().records, parked), record), session: createSession(record),
    ...leftByHand(st, 'antenna'),
  })
}

export function registerDesign(st: Store): string {
  const parked = park(st)
  const own = internals.get(st)!
  const id = nextAssetId([...Object.keys(st.get().records), ...own.storedIds()])
  const record = own.save(createRecord(id, st.get().design))
  st.set({
    mode: 'experimental', notice: `${id} registered from the Modeling design.`, playing: false,
    records: withRecord(withRecord(st.get().records, parked), record), session: createSession(record),
    ...leftByHand(st, 'antenna'),
  })
  return id
}

/** Another tab wrote to storage. */
export function onExternalChange(st: Store, records: Record<string, AssetRecord>): void {
  const { session, records: mine } = st.get()
  const merged = { ...mine, ...records }
  const incoming = records[session.record.id]
  if (incoming && internals.get(st)!.changedElsewhere(incoming))
    st.set({ records: merged, session: createSession(incoming), notice: OTHER_TAB })
  else st.set({ records: withRecord(merged, session.record) })
}
