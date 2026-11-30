// Guided missions (spec 5.9). A step completes when the state shows it, never on a "Next" button.
import { DEFAULT_DESIGN, DEFAULT_SCENARIO } from '../physics/types'
import { activeResult, openRecord, ownDesign, setMode, simulate, type AppState, type MissionProgress, type Mode, type Store } from '../state'
import { createRecord, degradation, deviations } from '../twin/session'

export interface MissionStep { text: string; target: string; done(s: AppState, m: MissionProgress): boolean } // target: data-tour value
export interface Mission { id: MissionProgress['id']; title: string; goal: string; mode: Mode; steps: MissionStep[]; learned: string }

const step = (target: string, text: string, done: MissionStep['done']): MissionStep => ({ target, text, done })
const status = (s: AppState) => s.session.status
const worn = (s: AppState) => degradation(s.session) >= s.session.record.controls.warn
const SETTLED: AppState['sim']['status'][] = ['done', 'unavailable', 'failed']
const tuned = (s: AppState) => { const r = activeResult(s), best = r.spectrum(r.resonance); return best > 0 && r.spectrum(s.design.lambda) >= 0.95 * best }

const connect = step('primary', 'Connect the antenna with the main button, bottom left.', (s) => status(s) === 'ready')
const start = step('primary', 'Start the experiment with the same button.', (s) => status(s) === 'running')

export const MISSIONS: Mission[] = [
  {
    id: 'tune', title: 'Tune the antenna', mode: 'modeling',
    goal: 'Make a design that responds strongly to the laser, then see what wear costs.',
    steps: [
      step('view-field', 'Show the field: choose Field above the 3D view.', (s) => s.view.kind === 'field'),
      step('length', 'Open the Spectrum chart. In the Antenna step, change the length until the laser reaches 95 % of the best response of the antenna.',
        // the estimate shown while a simulation is awaited or running does not count
        (s) => s.chart.modeling === 'spectrum' && SETTLED.includes(s.sim.status) && tuned(s)),
      step('gap', 'Narrow the gap to 8 nm or less.', (s) => activeResult(s).effectiveGap <= 8),
      step('compare', 'Press Compare to pin this design as the reference.', (s) => s.pinned !== null),
      step('wear', 'Apply wear: set Wear to 60% or more, in the Ageing scenario of the Antenna step.', (s) => s.scenario.wear >= 60),
      step('tab-ageing', 'Compare: open the Ageing chart and read the differences in the key numbers.', (s) => s.chart.modeling === 'ageing'),
      step('duration', 'Shorten the pulse and open the CEP response: set Duration to 6 fs or less in the Laser step.',
        (s) => s.chart.modeling === 'cep' && s.design.duration <= 6),
    ],
    learned: 'Geometry decides the response: length sets the resonance, a narrow gap concentrates the field, and wear undoes both. Only a pulse of a few cycles gives a clear phase signal.',
  },
  {
    id: 'drift', title: 'The laser drifts', mode: 'experimental',
    goal: 'See what the twin does, and does not do, when the laser moves away from its target. This uses a training antenna.',
    steps: [
      connect, start,
      step('bench-small-phase', 'In the Test bench, inject Small phase drift and watch: it stays within tolerance, so nothing happens.', (s) => {
        const { lastDisturbance, elapsed, record } = s.session
        const off = deviations(s.session)
        return lastDisturbance !== null && elapsed - lastDisturbance >= 2 && (off.cep !== 0 || off.ceo !== 0)
          && Math.abs(off.cep) <= record.controls.tolCep && Math.abs(off.ceo) <= record.controls.tolCeo
      }),
      step('bench-large-phase', 'Inject Large phase drift: the twin sends a correction.', (s, m) => s.session.record.corrections > m.baseline.corrections),
    ],
    learned: 'The twin compares the current with its model and acts only outside the tolerance. The correction closes the loop.',
  },
  {
    id: 'ageing', title: 'The antenna ages', mode: 'experimental',
    goal: 'Follow a training antenna from slight wear to Safe Pause and service.',
    steps: [
      connect, start,
      step('bench-slight-wear', 'In the Test bench, inject Slight wear and read the warning.', worn),
      step('calibrate', 'Select the Twin model step and choose Calibrate now (a running experiment also recalibrates by itself).',
        (s) => worn(s) && s.session.record.refSensitivity === s.session.record.sensitivity),
      step('bench-severe-wear', 'Inject Severe wear: the twin enters Safe Pause.', (s) => status(s) === 'safe-pause'),
      step('primary', 'Service the antenna with the main button.', (s) => !s.session.record.safePause && status(s) === 'ready'),
      step('primary', 'Restart the experiment: it never restarts by itself.', (s) => status(s) === 'running'),
    ],
    learned: 'Wear lowers sensitivity. The twin warns, recalibrates, and past the critical threshold stops until a service is done.',
  },
]

export function startMission(st: Store, id: Mission['id']): void {
  const mission = MISSIONS.find((m) => m.id === id)!
  const before = st.get().mission
  // restarting or chaining missions keeps what the user had before the first one, unless they changed it since
  const current = st.get().session.record.id
  const saved = { ...ownDesign(st), assetId: current === 'TRAINING' ? before!.saved.assetId : current }
  st.set({ mission: null })
  if (st.get().session.record.id === 'TRAINING') openRecord(st, st.get().records[saved.assetId]!)
  setMode(st, mission.mode)
  if (id === 'tune') {
    const s = st.get()
    st.set({
      design: { ...DEFAULT_DESIGN, gap: 20, length: 300 }, scenario: { ...DEFAULT_SCENARIO, wear: 0 }, pinned: null,
      view: { ...s.view, kind: 'shape' }, chart: { ...s.chart, modeling: 'pulse' }, selected: { ...s.selected, modeling: 'antenna' },
    })
  } else {
    openRecord(st, createRecord('TRAINING', DEFAULT_DESIGN))
    const s = st.get()
    st.set({
      chart: { ...s.chart, experimental: 'live' }, selected: { ...s.selected, experimental: 'antenna' },
      moreOpen: s.moreOpen.includes('bench') ? s.moreOpen : [...s.moreOpen, 'bench'],
    })
  }
  const { session } = st.get()
  st.set({ notice: null, mission: { id, step: 0, finished: false, saved, baseline: { corrections: session.record.corrections, elapsed: session.elapsed } } })
  simulate(st)
}

/** The progress after the current step, or null when it is not done yet. At most one step per call. */
export function advance(s: AppState): MissionProgress | null {
  const m = s.mission
  if (!m || m.finished) return null
  const { steps } = MISSIONS.find((x) => x.id === m.id)!
  if (!steps[m.step]!.done(s, m)) return null
  return { ...m, step: m.step + 1, finished: m.step + 1 >= steps.length }
}

/** Ends the mission, returns to the previous antenna and, on request, to the previous design. */
export function leaveMission(st: Store, restore: boolean): void {
  const m = st.get().mission
  if (!m) return
  st.set({ mission: null })
  if (st.get().session.record.id === 'TRAINING' || (restore && st.get().session.record.id !== m.saved.assetId))
    openRecord(st, st.get().records[m.saved.assetId]!)
  if (restore) st.set({ design: m.saved.design, scenario: m.saved.scenario, pinned: null })
  simulate(st)
}
