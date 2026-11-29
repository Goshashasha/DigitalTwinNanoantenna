// Mission panel in the right column, with the concerned control outlined. No overlay.
import type { Store } from '../state'
import { h, setText } from '../ui/dom'
import { richText } from '../ui/explain'
import { advance, leaveMission, MISSIONS, startMission, type Mission } from './missions'

export function mountMissionPanel(el: HTMLElement, store: Store, actions: HTMLElement): void {
  let listOpen = false
  const toggle = h('button', { type: 'button', 'aria-expanded': 'false', onclick: () => { listOpen = !listOpen; update(); if (listOpen) heading.focus() } }, 'Missions')
  actions.prepend(toggle)

  const heading = h('h2', { tabIndex: -1 })
  const content = h('div')
  const announce = h('p', { className: 'visually-hidden', role: 'status' }) // steps are read out politely
  el.append(heading, content, announce)

  const button = (label: string, run: () => void) => h('button', { type: 'button', 'data-mission-action': label, onclick: run }, label)
  const start = (m: Mission, label = `Start: ${m.title}`) => button(label, () => { listOpen = false; startMission(store, m.id); heading.focus() })

  const list = () => h('div', { className: 'mission-list' }, ...MISSIONS.map((m) => h('div', {}, h('h3', {}, m.title), h('p', { className: 'note' }, m.goal), start(m))))

  function current(): HTMLElement[] {
    const progress = store.get().mission!
    const mission = MISSIONS.find((m) => m.id === progress.id)!
    const following = MISSIONS[MISSIONS.indexOf(mission) + 1]
    const completed = progress.step >= mission.steps.length
    if (progress.finished)
      return [
        h('h3', {}, completed ? 'Mission complete' : 'Mission left'),
        h('p', {}, ...richText(completed ? mission.learned : 'You can get back the design you had before the mission.')),
        h('div', { className: 'mission-actions' },
          button('Restore my design', () => { leaveMission(store, true); toggle.focus() }),
          button('Keep this design', () => { leaveMission(store, false); toggle.focus() }),
          ...(following ? [start(following, 'Next mission')] : [])),
      ]
    return [
      h('p', { className: 'note' }, mission.goal),
      h('p', {}, h('strong', {}, `Step ${progress.step + 1} of ${mission.steps.length}`)),
      h('ol', {}, ...mission.steps.map((s, i) =>
        h('li', { 'data-state': i < progress.step ? 'done' : i === progress.step ? 'current' : 'todo', 'aria-current': i === progress.step ? 'step' : undefined }, s.text))),
      h('div', { className: 'mission-actions' },
        button('Restart', () => { startMission(store, mission.id); heading.focus() }),
        button('Skip mission', () => {
          if (following) startMission(store, following.id)
          else store.set({ mission: { ...progress, finished: true } })
          heading.focus()
        }),
        button('Leave mission', () => { store.set({ mission: { ...progress, finished: true } }); heading.focus() })),
    ]
  }

  function outline() {
    const { mission } = store.get()
    const target = mission && !mission.finished ? MISSIONS.find((m) => m.id === mission.id)!.steps[mission.step]!.target : undefined
    for (const node of document.querySelectorAll('.tour-target')) if (node.getAttribute('data-tour') !== target) node.classList.remove('tour-target')
    if (target) for (const node of document.querySelectorAll(`[data-tour="${target}"]`)) node.classList.add('tour-target')
  }

  let shown = ''
  function update() {
    const { mission } = store.get()
    toggle.setAttribute('aria-expanded', String(listOpen))
    const next = `${mission?.id}:${mission?.step}:${mission?.finished}:${listOpen}`
    if (next !== shown) {
      shown = next
      el.hidden = !mission && !listOpen
      const info = mission && MISSIONS.find((m) => m.id === mission.id)!
      setText(heading, info ? `Mission: ${info.title}` : 'Missions')
      const held = content.contains(document.activeElement)
      content.replaceChildren(...(mission ? current() : []), ...(listOpen ? [list()] : []))
      if (held) heading.focus() // the button that had the focus is gone
      setText(announce, !info ? '' : mission.finished
        ? (mission.step >= info.steps.length ? 'Mission complete.' : 'Mission left.')
        : `Step ${mission.step + 1} of ${info.steps.length}: ${info.steps[mission.step]!.text}`)
      if (mission) el.scrollIntoView({ block: 'nearest' })
    }
    outline()
  }

  store.subscribe((s) => {
    const next = advance(s)
    if (next) return store.set({ mission: next })
    update()
  })
  // targets can be rebuilt by other views after this one ran: outline again once they have
  store.subscribe(() => queueMicrotask(outline))
  update()
}
