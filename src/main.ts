import { mountCharts } from './charts/mount'
import { mountIntroduction } from './onboarding/introduction'
import { mountMissionPanel } from './onboarding/missionPanel'
import { mountScene } from './scene/antenna'
import { workerRunner } from './sim/runner'
import { createStore, onExternalChange, simulate } from './state'
import { loadRecords } from './storage/records'
import './styles.css'
import { mountBench } from './ui/bench'
import { mountExplain } from './ui/explain'
import { mountFileMenu } from './ui/fileMenu'
import { mountLog } from './ui/log'
import { mountLoop } from './ui/loop'
import { mountPrimary } from './ui/primary'
import { mountSettings } from './ui/settings'
import { mountShell } from './ui/shell'

function browserStorage(): Storage | null {
  try { return window.localStorage } catch { return null }
}

const storage = browserStorage()
const store = createStore(storage, () => new Date().toISOString(), workerRunner)
const slots = mountShell(document.getElementById('app')!, store)
mountFileMenu(slots.actions, store)
mountLoop(slots.loop, store)
mountSettings(slots.settings, store)
mountPrimary(slots.primary, store)
mountCharts(slots.charts, store)
const scene = mountScene(slots.scene, store)
mountBench(slots.bench, store)
mountLog(slots.log, store)
mountExplain(slots.explain, store)
mountMissionPanel(slots.mission, store, slots.actions)
mountIntroduction(document.getElementById('app')!, store, scene) // last: it takes the focus
simulate(store) // the design kept from the last visit

window.addEventListener('storage', (e) => {
  if (e.key === 'phz-assets-v2' || e.key === null) onExternalChange(store, loadRecords(storage).records)
})

// one tick per second; restarted when a calibration begins so that it lasts a full second
let timer = 0
function startTimer() {
  clearInterval(timer)
  timer = window.setInterval(() => { if (store.get().mode === 'experimental') store.dispatch({ type: 'tick' }) }, 1000)
}
store.subscribe((s, prev) => { if (s.session.status === 'calibrating' && prev.session.status !== 'calibrating') startTimer() })
startTimer()
