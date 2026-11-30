// Application state. Views subscribe and update in place.
import { computeProxy, effectiveGeometry } from './physics/proxy'
import { meshFor, REFINED, resultFromSim, simKey, type SimData } from './physics/simulated'
import type { Design, FieldLayer, PhysicsResult, Scenario } from './physics/types'
import { createJobs, TOO_SMALL, type Jobs, type Runner, type SimStatus } from './sim/jobs'
import { loadPrefs, loadRecords, nextAssetId, parseRecord, savePrefs, saveRecord } from './storage/records'
import { createRecord, createSession, reduce, type Action, type AssetRecord, type Session } from './twin/session'

export type Mode = 'modeling' | 'experimental'
export type StepId = 'laser' | 'antenna' | 'current' | 'twin' | 'decision'
export type ModelChart = 'pulse' | 'cep' | 'spectrum' | 'ageing' | 'map'
export type ExpChart = 'live' | 'history'
export const PANELS = ['tutorial', 'numbers', 'log', 'help'] as const
export type PanelId = (typeof PANELS)[number]
export type FoldId = 'loop' | 'settings' | 'scene' | 'charts'
export type TutorialId = 'basics' | 'tune' | 'drift' | 'ageing'
export interface SimState {
  key: string | null // identifies the runs of the design on screen
  status: SimStatus; progress: number; reason?: string
  dx: number | null // mesh of the simulated result on screen, null while it is estimated
  draftEnhancement: number | null // the draft beside a refined result, or beside the refinement in progress
}
export interface AppState {
  mode: Mode; design: Design; scenario: Scenario; pinned: { design: Design; scenario: Scenario } | null
  selected: Record<Mode, StepId>; timeFs: number; playing: boolean
  view: { kind: 'shape' | 'field' | 'charges'; layer: FieldLayer; camera: 'perspective' | 'top' | 'gap' }
  chart: { modeling: ModelChart; experimental: ExpChart }; session: Session; records: Record<string, AssetRecord>
  panel: PanelId | null; folded: FoldId[]; tutorialsDone: TutorialId[]
  moreOpen: string[]; introSeen: boolean; introOpen: boolean; tutorial: TutorialProgress | null; notice: string | null; storageOk: boolean
  sim: SimState; jobs: Jobs | null // null without a runner: everything stays estimated
}
export interface TutorialProgress {
  id: TutorialId; step: number; baseline: { corrections: number; elapsed: number }
  saved: { design: Design; scenario: Scenario; assetId: string }; finished: boolean
}
export interface Store {
  get(): AppState; set(patch: Partial<AppState>): void; dispatch(a: Action): void
  subscribe(fn: (s: AppState, prev: AppState) => void): () => void
}

const OTHER_TAB = 'This antenna was changed in another tab. Connect again.'
const WAIT_MS = 400 // after a control is let go, before its simulation starts

interface Internals {
  /** Saves and returns the record to keep: the argument, or the one storage refused to overwrite. */
  save(r: AssetRecord, serviced?: boolean): AssetRecord
  stored(id: string): AssetRecord | undefined
  storedIds(): string[]
  /** True when storage holds another version of this antenna than the last one seen here. */
  changedElsewhere(r: AssetRecord): boolean
  /** The design that belongs to the user: during a tutorial, the one kept aside. */
  ownDesign(): { design: Design; scenario: Scenario }
  simulate(): void
  refine(): void
}
const internals = new WeakMap<Store, Internals>()
const canonical = (r: AssetRecord) => { const p = parseRecord(r); return p.ok ? JSON.stringify(p.value) : '' }
const withRecord = (records: Record<string, AssetRecord>, r: AssetRecord) =>
  r.id === 'TRAINING' ? records : { ...records, [r.id]: r }

export function createStore(storage: Storage | null, now: () => string, runner?: Runner): Store {
  const prefs = loadPrefs(storage)
  const loaded = loadRecords(storage)
  const seen = new Map(Object.values(loaded.records).map((r) => [r.id, canonical(r)]))
  const jobs = runner ? createJobs(runner) : null
  let state: AppState = {
    mode: 'modeling', design: prefs.design, scenario: prefs.scenario, pinned: null,
    selected: { modeling: 'antenna', experimental: 'antenna' }, timeFs: 0, playing: false,
    view: { kind: 'shape', layer: 'total', camera: 'perspective' },
    chart: { modeling: 'pulse', experimental: 'live' },
    session: createSession(loaded.records['ANT-001']!), records: loaded.records,
    panel: prefs.panel, folded: prefs.folded, tutorialsDone: prefs.tutorialsDone, moreOpen: prefs.moreOpen, introSeen: prefs.introSeen, introOpen: !prefs.introSeen,
    tutorial: null, notice: null, storageOk: loaded.ok,
    sim: { key: null, status: 'idle', progress: 0, dx: null, draftEnhancement: null }, jobs,
  }
  state.sim = simState(state)
  const listeners = new Set<(s: AppState, prev: AppState) => void>()
  let movedOn = false // the design was edited after a tutorial ended, while its offer was still open
  const ownDesign = () => {
    const { design, scenario } = state.tutorial && !movedOn ? state.tutorial.saved : state
    return { design, scenario }
  }

  let waiting: ReturnType<typeof setTimeout> | undefined
  let inFlight: SimState | null = null // the run in progress, also while another design is on screen
  let next = false // the design on screen waits for the run of the reference to end
  const pinnedKey = () => (state.mode === 'modeling' && state.pinned ? keyOf(state.pinned.design, state.pinned.scenario.wear) : null)
  /** Once the design on screen is settled, simulates a reference that only has an estimate. */
  const completePinned = () => {
    const { pinned, sim } = state
    if (!pinned || pinnedKey() === null || pinnedKey() === sim.key || kept(state, pinned.design, pinned.scenario.wear)) return
    const mesh = draftMesh(pinned.design, pinned.scenario.wear)
    if (mesh !== null && sim.status !== 'running' && sim.status !== 'idle' && !inFlight && waiting === undefined)
      run(pinned.design, pinned.scenario.wear, mesh, null)
  }
  const schedule = () => {
    clearTimeout(waiting)
    waiting = setTimeout(() => {
      waiting = undefined
      const { status } = state.sim
      const mesh = meshOf(state)
      if (mesh === null || (status !== 'idle' && status !== 'failed')) return
      // the reference is being simulated: the design on screen comes right after
      if (inFlight && inFlight.key === pinnedKey() && inFlight.key !== state.sim.key) { next = true; return }
      run(...shown(state), mesh, null)
    }, WAIT_MS)
  }
  function run(design: Design, wear: number, dx: number, draftEnhancement: number | null) {
    const key = keyOf(design, wear)
    inFlight = null
    next = false
    jobs?.request(design, { wear, pulses: 0 }, dx, (e) => {
      const running: SimState | null = e.status === 'running'
        ? { key, status: 'running', progress: e.progress, dx: null, draftEnhancement } : null
      inFlight = running
      if (state.sim.key !== key) { // another design is on screen: the result only goes to the cache
        if (running) return
        if (key === pinnedKey() && e.status === 'done') store.set({ sim: { ...state.sim } }) // the views read the reference again
        if (next) { next = false; schedule() }
        return
      }
      if (!running) {
        const settled = simState(state)
        // after a failed refinement the draft stays, and Refine can be tried again
        const failed = e.status === 'failed' ? { status: settled.status === 'done' ? settled.status : e.status, reason: e.reason } : {}
        store.set({ sim: { ...settled, ...failed } })
        if (e.status === 'done') completePinned()
        return
      }
      // small steps would redraw every view dozens of times a second
      if (state.sim.status === 'running' && e.progress - state.sim.progress < 0.05) return
      store.set({ sim: whileRunning(state, running) })
    })
  }

  /** The simulation belongs to the design on screen: another one takes its place at once. */
  function follow(prev: AppState) {
    const next = simState(state)
    if (next.key === state.sim.key) {
      const { sim } = state
      // the draft is read with the settings of the moment, like the refined result beside it
      if (sim.draftEnhancement !== null) state = { ...state, sim: { ...sim, draftEnhancement: draftOf(state) } }
      return
    }
    // a new value stops the run of the old one; another antenna or mode lets it end, for the cache
    if (inFlight && inFlight.key !== pinnedKey() && state.mode === prev.mode && state.session.record.id === prev.session.record.id) {
      jobs!.cancel()
      inFlight = null
    }
    state = { ...state, sim: inFlight && inFlight.key === next.key ? whileRunning(state, inFlight) : next }
    if (waiting !== undefined) schedule() // the wait restarts at any new change
  }

  const store: Store = {
    get: () => state,
    set(patch) {
      const prev = state
      state = { ...state, ...patch }
      if ((['design', 'scenario', 'mode', 'session'] as const).some((k) => state[k] !== prev[k])) follow(prev)
      if (state.pinned && state.pinned !== prev.pinned) completePinned()
      if (state.tutorial !== prev.tutorial) movedOn = false
      else if (state.tutorial?.finished && (state.design !== prev.design || state.scenario !== prev.scenario)) movedOn = true
      if ((['design', 'scenario', 'panel', 'folded', 'tutorialsDone', 'moreOpen', 'introSeen', 'tutorial'] as const).some((k) => state[k] !== prev[k]))
        savePrefs(storage, { ...ownDesign(), panel: state.panel, folded: state.folded, tutorialsDone: state.tutorialsDone, moreOpen: state.moreOpen, introSeen: state.introSeen })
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
    simulate() { if (jobs) schedule() },
    refine() {
      const { status, dx } = state.sim
      if (status !== 'done' || dx === null || dx <= REFINED) return
      const draftEnhancement = activeResult(state).enhancement
      run(...shown(state), REFINED, draftEnhancement)
    },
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

/** The design and wear on screen: Experimental uses the registered geometry, never the hypothetical wear. */
const shown = (s: AppState): [Design, number] =>
  s.mode === 'experimental' ? [s.session.record.design, 0] : [s.design, s.scenario.wear]

const cache = new WeakMap<Design, Map<number, PhysicsResult>>()
/** The instant estimate, whatever has been simulated. */
export function estimateResult(design: Design, wear: number): PhysicsResult {
  const byWear = cache.get(design) ?? new Map<number, PhysicsResult>()
  cache.set(design, byWear)
  const result = byWear.get(wear) ?? computeProxy(design, { wear, pulses: 0 })
  byWear.set(wear, result)
  return result
}

// one result per set of runs and design: views cache by result object
const simulations = new WeakMap<SimData, WeakMap<Design, PhysicsResult>>()
function simulatedResult(design: Design, wear: number, data: SimData): PhysicsResult {
  const byDesign = simulations.get(data) ?? new WeakMap<Design, PhysicsResult>()
  simulations.set(data, byDesign)
  const result = byDesign.get(design) ?? resultFromSim(design, { wear, pulses: 0 }, data)
  byDesign.set(design, result)
  return result
}

const draftMesh = (design: Design, wear: number) => meshFor(effectiveGeometry(design, { wear, pulses: 0 }).gap)
/** Identifies the simulation of a design, whatever the mesh of its latest run. */
const keyOf = (design: Design, wear: number) => simKey(design, { wear, pulses: 0 }, draftMesh(design, wear) ?? 0)
const meshOf = (s: AppState) => draftMesh(...shown(s))

/** The runs kept for a design, the refined mesh first. */
function kept(s: AppState, design: Design, wear: number): SimData | undefined {
  const dx = draftMesh(design, wear)
  if (!s.jobs || dx === null) return undefined
  const scenario = { wear, pulses: 0 }
  return s.jobs.get(simKey(design, scenario, REFINED)) ?? s.jobs.get(simKey(design, scenario, dx))
}

function resultFor(s: AppState, design: Design, wear: number): PhysicsResult {
  const data = kept(s, design, wear)
  return data ? simulatedResult(design, wear, data) : estimateResult(design, wear)
}

export const activeResult = (s: AppState) => resultFor(s, ...shown(s))
export const pinnedResult = (s: AppState) =>
  s.mode === 'modeling' && s.pinned ? resultFor(s, s.pinned.design, s.pinned.scenario.wear) : null

/** Enhancement of the draft runs of the design on screen, when they are kept. */
function draftOf(s: AppState): number | null {
  const [design, wear] = shown(s)
  const dx = draftMesh(design, wear)
  const data = dx === null ? undefined : s.jobs?.get(simKey(design, { wear, pulses: 0 }, dx))
  return data ? simulatedResult(design, wear, data).enhancement : null
}

/** What is known, with no run in progress, about the simulation of the design on screen. */
function simState(s: AppState): SimState {
  const [design, wear] = shown(s)
  const dx = draftMesh(design, wear)
  const idle: SimState = { key: simKey(design, { wear, pulses: 0 }, dx ?? 0), status: 'idle', progress: 0, dx: null, draftEnhancement: null }
  if (!s.jobs) return idle
  if (dx === null) return { ...idle, status: 'unavailable', reason: TOO_SMALL }
  const data = kept(s, design, wear)
  if (!data) return idle
  return { ...idle, status: 'done', progress: 1, dx: data.dx, draftEnhancement: data.dx < dx ? draftOf(s) : null }
}

/** The state of a run in progress, with whatever result is already on screen. */
const whileRunning = (s: AppState, running: SimState): SimState =>
  ({ ...running, dx: simState(s).dx, draftEnhancement: running.draftEnhancement === null ? null : draftOf(s) })

/** Asks for the simulation of the design on screen, once it has been left alone for a moment. Never from a tick. */
export const simulate = (st: Store) => internals.get(st)!.simulate()
/** Computes the design on screen again on the finest mesh. */
export const refine = (st: Store) => internals.get(st)!.refine()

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
  simulate(st)
}

/** A switch made by hand ends a running tutorial; its panel still offers the earlier design. */
function leftByHand(st: Store, what: string): Partial<AppState> {
  const m = st.get().tutorial
  return m && !m.finished ? { tutorial: { ...m, finished: true }, notice: `Tutorial left: you changed the ${what}.` } : {}
}

export function setMode(st: Store, mode: Mode): void {
  if (st.get().mode === mode) return
  const parked = park(st)
  // the training antenna belongs to its tutorial: another mode shows the antenna used before it
  const { records, tutorial } = st.get()
  const record = parked.id === 'TRAINING' ? records[tutorial?.saved.assetId ?? 'ANT-001']! : parked
  st.set({
    mode, notice: null, playing: false, records: withRecord(records, record), session: createSession(record),
    ...leftByHand(st, 'mode'),
  })
  simulate(st)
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
  simulate(st)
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
  simulate(st)
  return id
}

/** Another tab wrote to storage. */
export function onExternalChange(st: Store, records: Record<string, AssetRecord>): void {
  const { session, records: mine } = st.get()
  const merged = { ...mine, ...records }
  const incoming = records[session.record.id]
  if (incoming && internals.get(st)!.changedElsewhere(incoming)) {
    st.set({ records: merged, session: createSession(incoming), notice: OTHER_TAB })
    simulate(st)
  } else st.set({ records: withRecord(merged, session.record) })
}
