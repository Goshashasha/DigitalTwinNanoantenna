// Guided tutorials. A step completes when the state shows it, never on a "Next" button, and asks for one thing only.
import { laserShare, sharePercent } from '../physics/share'
import { DEFAULT_DESIGN, DEFAULT_SCENARIO } from '../physics/types'
import { activeResult, openRecord, ownDesign, setMode, simulate, type AppState, type Mode, type ModelChart, type PanelId, type StepId, type Store, type TutorialId, type TutorialProgress } from '../state'
import { createRecord, degradation, deviations } from '../twin/session'
import type { Picture } from './pictures'

/** How far the state is from what the step asks. value and goal are positions along the bar, 0..1. */
export interface Gauge { value: number; goal: number; text: string }
export interface TutorialStep {
  text: string; why: string; picture: Picture
  target: string // data-tour value of the control to use
  at?: StepId // loop step whose settings hold that control
  gauge?(s: AppState): Gauge
  done(s: AppState, t: TutorialProgress): boolean
}
export interface Tutorial { id: TutorialId; title: string; goal: string; mode: Mode; steps: TutorialStep[]; learned: string }

const status = (s: AppState) => s.session.status
const worn = (s: AppState) => degradation(s.session) >= s.session.record.controls.warn
const onChart = (chart: ModelChart) => (s: AppState) => s.chart.modeling === chart
const onPanel = (panel: PanelId) => (s: AppState) => s.panel === panel

const GOAL = 0.95
// the estimate shown while a simulation is awaited or running does not count
const settled = (s: AppState) => ['done', 'unavailable', 'failed'].includes(s.sim.status)
const share = (s: AppState) => laserShare(activeResult(s), s.design.lambda) ?? 0
const tuning = (s: AppState): Gauge => {
  const now = share(s)
  const advice = now < GOAL ? (activeResult(s).resonance > s.design.lambda ? 'Too long: shorten it.' : 'Too short: lengthen it.')
    : settled(s) ? 'Tuned.' : s.sim.status === 'running' ? 'Checking with a simulation…' : 'Release the control to check it with a simulation.'
  return { value: now, goal: GOAL, text: `Laser at ${sharePercent(now)} % of the best response. Goal: 95 %. ${advice}` }
}
const worse = (s: AppState): Gauge => {
  const { warn, critical } = s.session.record.controls
  const loss = degradation(s.session)
  return { value: loss / critical, goal: warn / critical, text: `Degradation ${loss.toFixed(1)} %. Warning at ${warn} %, Safe Pause at ${critical} %.` }
}
const phase = (s: AppState): Gauge => {
  const off = Math.abs(deviations(s.session).cep), { tolCep } = s.session.record.controls
  return { value: off / (2 * tolCep), goal: 0.5, text: `Phase ${off.toFixed(1)}° from target. Tolerance: ${tolCep}°.` }
}

const connect: TutorialStep = {
  text: 'Press Connect antenna, bottom left.', why: 'The twin first calibrates: it records the response of the antenna as its reference. The antenna is simulated.',
  picture: 'connect', target: 'primary', done: (s) => status(s) === 'ready',
}
const start: TutorialStep = {
  text: 'Press Start experiment, the same button.', why: 'The measured current now arrives every second and is drawn over the predicted one.',
  picture: 'start', target: 'primary', done: (s) => status(s) === 'running',
}

export const TUTORIALS: Tutorial[] = [
  {
    id: 'basics', title: 'First steps', mode: 'modeling',
    goal: 'Find your way: the light, the loop, the charts and the panels.',
    steps: [
      { text: 'Press Play, under the 3D view.', why: 'A pulse of light crosses the antenna. It lasts a few femtoseconds, slowed down here to ten seconds.',
        picture: 'play', target: 'play', done: (s) => s.playing },
      { text: 'Choose Field, above the 3D view.', why: 'Red and blue are the two directions of the field. It is strongest in the gap: that is what the antenna is for.',
        picture: 'field', target: 'view-field', done: (s) => s.view.kind === 'field' },
      { text: 'Click Laser in the loop, at the top.', why: 'The five boxes are the loop of the twin. Click one to see its settings on the left.',
        picture: 'loop', target: 'step-laser', done: (s) => s.selected.modeling === 'laser' },
      { text: 'Open the Spectrum chart, under the 3D view.', why: 'Each tab answers one question. This one: which wavelengths does the antenna amplify?',
        picture: 'spectrum', target: 'tab-spectrum', done: onChart('spectrum') },
      { text: 'Open Key numbers, top right.', why: 'The results of the design in numbers, and where each one comes from.',
        picture: 'numbers', target: 'panel-numbers', done: onPanel('numbers') },
      { text: 'Open Help, top right.', why: 'It says in plain words what is on screen, and explains every term.',
        picture: 'help', target: 'panel-help', done: onPanel('help') },
    ],
    learned: 'The loop gives the settings, the middle shows the result, and the buttons at the top right open what you need beside it.',
  },
  {
    id: 'tune', title: 'Tune the antenna', mode: 'modeling',
    goal: 'Make a design that responds strongly to the laser, then see what wear costs.',
    steps: [
      { text: 'Choose Field, above the 3D view.', why: 'You will see the field grow in the gap as the design improves.',
        picture: 'field', target: 'view-field', done: (s) => s.view.kind === 'field' },
      { text: 'Open the Spectrum chart.', why: 'The curve is the response of the antenna, the mark is the laser. This antenna is too long: its best response is far from the laser.',
        picture: 'spectrum', target: 'tab-spectrum', done: onChart('spectrum') },
      { text: 'Move the Length slider until the laser reaches 95 % of the best response.', why: 'A shorter antenna responds to a shorter wavelength. Let go of the slider: a simulation then confirms the value.',
        picture: 'length', target: 'length', at: 'antenna', gauge: tuning, done: (s) => settled(s) && share(s) >= GOAL },
      { text: 'Narrow the gap to 8 nm or less.', why: 'The closer the tips, the more the field concentrates between them.',
        picture: 'gap', target: 'gap', at: 'antenna',
        gauge: (s) => { const { effectiveGap } = activeResult(s); return { value: (24 - effectiveGap) / 24, goal: 16 / 24, text: `Gap ${effectiveGap.toFixed(1)} nm. Goal: 8 nm or less.` } },
        done: (s) => activeResult(s).effectiveGap <= 8 },
      { text: 'Press Set as reference, above the charts.', why: 'This design is kept. Charts draw it dotted, so you can see what your next changes do.',
        picture: 'reference', target: 'compare', done: (s) => s.pinned !== null },
      { text: 'Set Wear to 60 % or more.', why: 'Wear is a what-if: it widens the gap and rounds the tips, as strong light can do.',
        picture: 'wear', target: 'wear', at: 'antenna',
        gauge: (s) => ({ value: s.scenario.wear / 100, goal: 0.6, text: `Wear ${s.scenario.wear} %. Goal: 60 %.` }),
        done: (s) => s.scenario.wear >= 60 },
      { text: 'Open Key numbers, top right.', why: 'Read what wear costs: each number shows its difference with the reference.',
        picture: 'numbers', target: 'panel-numbers', done: onPanel('numbers') },
      { text: 'Open the Ageing chart.', why: 'The signal for every level of wear. It does not fall steadily: it can rise first.',
        picture: 'ageing', target: 'tab-ageing', done: onChart('ageing') },
      { text: 'Set Duration to 6 fs or less.', why: 'A shorter pulse holds fewer oscillations, so the phase of the light matters more.',
        picture: 'duration', target: 'duration', at: 'laser',
        gauge: (s) => ({ value: (14 - s.design.duration) / 12, goal: 8 / 12, text: `Duration ${s.design.duration} fs. Goal: 6 fs or less.` }),
        done: (s) => s.design.duration <= 6 },
      { text: 'Open the CEP response chart.', why: 'The current goes up and down with the phase of the light: this is what the antenna measures.',
        picture: 'cep', target: 'tab-cep', done: onChart('cep') },
    ],
    learned: 'Geometry decides the response: length sets the resonance, a narrow gap concentrates the field, and wear undoes both. Only a pulse of a few cycles gives a clear phase signal.',
  },
  {
    id: 'drift', title: 'The laser drifts', mode: 'experimental',
    goal: 'See what the twin does, and does not do, when the laser moves away from its target. Uses a training antenna.',
    steps: [
      connect, start,
      { text: 'In the Test bench, bottom left, inject Small phase drift and wait two seconds.', why: 'The drift stays within tolerance, so the twin does nothing. Watch the phase dial.',
        picture: 'within', target: 'bench-small-phase', gauge: phase,
        done: (s) => {
          const { lastDisturbance, elapsed, record } = s.session
          const off = deviations(s.session)
          return lastDisturbance !== null && elapsed - lastDisturbance >= 2 && (off.cep !== 0 || off.ceo !== 0)
            && Math.abs(off.cep) <= record.controls.tolCep && Math.abs(off.ceo) <= record.controls.tolCeo
        } },
      { text: 'Inject Large phase drift.', why: 'The drift is outside the tolerance: the twin sends a correction to the laser, and the loop closes at the top.',
        picture: 'outside', target: 'bench-large-phase', gauge: phase, done: (s, t) => s.session.record.corrections > t.baseline.corrections },
    ],
    learned: 'The twin compares the current with its model and acts only outside the tolerance. The correction closes the loop.',
  },
  {
    id: 'ageing', title: 'The antenna ages', mode: 'experimental',
    goal: 'Follow a training antenna from slight wear to Safe Pause and service.',
    steps: [
      connect, start,
      { text: 'In the Test bench, bottom left, inject Slight wear.', why: 'The antenna gives less signal and crosses the warning level.',
        picture: 'warning', target: 'bench-slight-wear', gauge: worse, done: worn },
      { text: 'Click Twin model in the loop, then Calibrate now.', why: 'The model takes the new response as its reference. A running experiment also does it by itself.',
        picture: 'calibrate', target: 'calibrate', at: 'twin',
        done: (s) => worn(s) && s.session.record.refSensitivity === s.session.record.sensitivity },
      { text: 'Inject Severe wear.', why: 'Past the critical level the twin protects the antenna: it enters Safe Pause.',
        picture: 'pause', target: 'bench-severe-wear', gauge: worse, done: (s) => status(s) === 'safe-pause' },
      { text: 'Press Service antenna, bottom left.', why: 'Only a service ends a Safe Pause.',
        picture: 'service', target: 'primary', done: (s) => !s.session.record.safePause && status(s) === 'ready' },
      { text: 'Press Start experiment.', why: 'It never restarts by itself: a person decides.',
        picture: 'start', target: 'primary', done: (s) => status(s) === 'running' },
    ],
    learned: 'Wear lowers sensitivity. The twin warns, recalibrates, and past the critical threshold stops until a service is done.',
  },
]

/** The step to do now, null outside a tutorial. */
export function currentStep(s: AppState): TutorialStep | null {
  const t = s.tutorial
  return t && !t.finished ? TUTORIALS.find((x) => x.id === t.id)!.steps[t.step]! : null
}

/** Tutorials completed, and the share of all the steps including those of the one in progress. */
export function completion(s: AppState): { done: number; total: number; share: number } {
  const total = TUTORIALS.reduce((n, t) => n + t.steps.length, 0)
  const steps = TUTORIALS.reduce((n, t) =>
    n + (s.tutorialsDone.includes(t.id) ? t.steps.length : s.tutorial?.id === t.id ? s.tutorial.step : 0), 0)
  return { done: s.tutorialsDone.length, total: TUTORIALS.length, share: steps / total }
}

/** The design on screen is not the one the user had before the tutorial. */
export const changedDesign = (s: AppState) =>
  !!s.tutorial && JSON.stringify([s.design, s.scenario]) !== JSON.stringify([s.tutorial.saved.design, s.tutorial.saved.scenario])

export function startTutorial(st: Store, id: TutorialId): void {
  const tutorial = TUTORIALS.find((t) => t.id === id)!
  const before = st.get().tutorial
  // restarting or chaining tutorials keeps what the user had before the first one, unless they changed it since
  const current = st.get().session.record.id
  const saved = { ...ownDesign(st), assetId: current === 'TRAINING' ? before!.saved.assetId : current }
  st.set({ tutorial: null })
  if (st.get().session.record.id === 'TRAINING') openRecord(st, st.get().records[saved.assetId]!)
  setMode(st, tutorial.mode)
  const s = st.get()
  if (tutorial.mode === 'modeling')
    st.set({
      ...(id === 'tune' ? { design: { ...DEFAULT_DESIGN, gap: 20, length: 300 }, scenario: { ...DEFAULT_SCENARIO, wear: 0 }, pinned: null } : {}),
      view: { ...s.view, kind: 'shape' }, chart: { ...s.chart, modeling: 'pulse' }, selected: { ...s.selected, modeling: 'antenna' }, playing: false,
    })
  else {
    openRecord(st, createRecord('TRAINING', DEFAULT_DESIGN))
    st.set({
      chart: { ...s.chart, experimental: 'live' }, selected: { ...s.selected, experimental: 'antenna' },
      moreOpen: s.moreOpen.includes('bench') ? s.moreOpen : [...s.moreOpen, 'bench'],
    })
  }
  const { session } = st.get()
  // the coach stands alone: the panel below it would be a second thing to read
  // nothing a step asks for is folded away
  st.set({ panel: null, folded: [], notice: null, tutorial: { id, step: 0, finished: false, saved, baseline: { corrections: session.record.corrections, elapsed: session.elapsed } } })
  simulate(st)
}

/** The progress after the current step, or null when it is not done yet. At most one step per call. */
export function advance(s: AppState): TutorialProgress | null {
  const step = currentStep(s)
  const t = s.tutorial
  if (!step || !t || !step.done(s, t)) return null
  const length = TUTORIALS.find((x) => x.id === t.id)!.steps.length
  return { ...t, step: t.step + 1, finished: t.step + 1 >= length }
}

/** Ends the tutorial, returns to the previous antenna and, on request, to the previous design. */
export function leaveTutorial(st: Store, restore: boolean): void {
  const t = st.get().tutorial
  if (!t) return
  st.set({ tutorial: null, panel: 'tutorial' })
  if (st.get().session.record.id === 'TRAINING' || (restore && st.get().session.record.id !== t.saved.assetId))
    openRecord(st, st.get().records[t.saved.assetId]!)
  if (restore) st.set({ design: t.saved.design, scenario: t.saved.scenario, pinned: null })
  simulate(st)
}
