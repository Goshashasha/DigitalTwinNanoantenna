// Tutorials: the step in progress stays at the top of the right column whatever the panel below (the coach),
// and the Tutorial panel lists what is done and what is to come. The concerned control is only outlined.
import type { Store } from '../state'
import { h, setText } from '../ui/dom'
import { richText } from '../ui/explain'
import { picture } from './pictures'
import { advance, changedDesign, completion, currentStep, leaveTutorial, startTutorial, TUTORIALS, type Tutorial } from './tutorials'

const bar = (label: string) => h('progress', { max: 1, 'aria-label': label }) as HTMLProgressElement
const button = (label: string, run: () => void, primary = false) =>
  h('button', { type: 'button', className: primary ? 'primary' : '', onclick: run }, label)

export function mountTutorials(coach: HTMLElement, list: HTMLElement, store: Store): void {
  const heading = h('h2', { tabIndex: -1 })
  const content = h('div')
  const gauge = { text: h('p', { className: 'gauge-text' }), fill: h('span', { className: 'gauge-fill' }), goal: h('span', { className: 'gauge-goal' }) }
  const gaugeBar = h('div', { className: 'gauge', 'aria-hidden': 'true' }, gauge.fill, gauge.goal)
  const gaugeBlock = h('div', {}, gaugeBar, gauge.text)
  const announce = h('p', { className: 'visually-hidden', role: 'status' }) // steps are read out politely
  coach.append(heading, content, announce)

  const start = (t: Tutorial) => { startTutorial(store, t.id); heading.focus() }
  const leave = (restore: boolean) => {
    leaveTutorial(store, restore)
    document.querySelector<HTMLElement>('[data-tour="panel-tutorial"]')!.focus()
  }

  /** The folded view that hides a control. */
  const foldedAway = (target: HTMLElement | null) =>
    target && !target.getClientRects().length ? target.closest<HTMLElement>('.folded') : null

  function showMe() {
    const step = currentStep(store.get())
    if (!step) return
    const { selected, mode } = store.get()
    if (step.at && selected[mode] !== step.at) store.set({ selected: { ...selected, [mode]: step.at } })
    const target = document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`)
    if (!target) return
    const away = foldedAway(target)
    if (away) store.set({ folded: store.get().folded.filter((id) => id !== away.dataset.fold) })
    for (let fold = target.closest('details'); fold; fold = fold.parentElement!.closest('details')) fold.open = true
    target.scrollIntoView({ block: 'nearest' })
    ;(target.matches('button') ? target : target.querySelector<HTMLElement>('input, select, button'))?.focus()
  }

  function current(): HTMLElement[] {
    const progress = store.get().tutorial!
    const tutorial = TUTORIALS.find((t) => t.id === progress.id)!
    const following = TUTORIALS[TUTORIALS.indexOf(tutorial) + 1]
    const total = tutorial.steps.length
    const completed = progress.step >= total
    const segments = h('div', { className: 'segments', 'aria-hidden': 'true' },
      ...tutorial.steps.map((_, i) => h('span', { 'data-state': i < progress.step ? 'done' : i === progress.step ? 'current' : 'todo' })))
    if (progress.finished)
      return [
        segments,
        h('h3', {}, completed ? '✓ Tutorial complete' : 'Tutorial left'),
        h('p', {}, ...richText(completed ? tutorial.learned : 'Start it again whenever you like from the Tutorial panel.')),
        h('div', { className: 'tutorial-actions' },
          ...(completed && following ? [button(`Next: ${following.title}`, () => start(following), true)] : []),
          ...(changedDesign(store.get())
            ? [button('Restore my design', () => leave(true)), button('Keep this design', () => leave(false))]
            : [button('Close', () => leave(false))])),
      ]
    const step = tutorial.steps[progress.step]!
    return [
      h('p', { className: 'note' }, `Step ${progress.step + 1} of ${total}`), segments,
      picture(step.picture),
      h('p', { className: 'coach-text' }, step.text),
      gaugeBlock,
      h('p', { className: 'note' }, ...richText(step.why)),
      h('div', { className: 'tutorial-actions' },
        button('Show me where', showMe, true),
        button('Restart', () => start(tutorial)),
        button('Leave', () => { store.set({ tutorial: { ...progress, finished: true } }); heading.focus() })),
    ]
  }

  function updateGauge() {
    const state = store.get()
    const g = currentStep(state)?.gauge?.(state)
    gaugeBlock.hidden = !g
    if (!g) return
    gauge.fill.style.width = `${100 * Math.min(1, Math.max(0, g.value))}%`
    gauge.goal.style.left = `${100 * g.goal}%`
    setText(gauge.text, g.text)
  }

  // the list
  const overall = bar('Tutorials completed')
  const overallText = h('p', { className: 'note' })
  const rows = TUTORIALS.map((t) => ({
    t, state: h('span', { className: 'tutorial-state' }), bar: bar(`Progress of ${t.title}`),
    button: button('Start', () => start(t)),
  }))
  list.append(
    h('div', { className: 'overall' }, overall, overallText),
    h('ol', { className: 'tutorial-list' }, ...rows.map((r) =>
      h('li', { 'data-id': r.t.id }, h('h3', {}, r.t.title), r.state, h('p', { className: 'note' }, r.t.goal), r.bar, r.button))))
  const badge = h('span', { className: 'count', 'aria-hidden': 'true' })
  document.querySelector('[data-tour="panel-tutorial"]')?.append(badge)

  function updateList() {
    const s = store.get()
    const { done, total, share } = completion(s)
    overall.value = share
    setText(overallText, `${done} of ${total} tutorials completed, ${Math.round(100 * share)} %`)
    setText(badge, ` ${done}/${total}`)
    for (const r of rows) {
      const running = s.tutorial?.id === r.t.id && !s.tutorial.finished
      const finished = s.tutorialsDone.includes(r.t.id)
      const state = running ? 'current' : finished ? 'done' : 'todo'
      r.state.parentElement!.dataset.state = state
      setText(r.state, running ? `Step ${s.tutorial!.step + 1} of ${r.t.steps.length}` : finished ? '✓ Completed' : `To do, ${r.t.steps.length} steps`)
      r.bar.value = running ? s.tutorial!.step / r.t.steps.length : finished ? 1 : 0
      setText(r.button, running || finished ? 'Start again' : 'Start')
      r.button.setAttribute('aria-label', `${running || finished ? 'Start again' : 'Start'}: ${r.t.title}`)
    }
  }

  function outline() {
    const step = currentStep(store.get())
    const find = (target: string) => [...document.querySelectorAll(`[data-tour="${target}"]`)].filter((n) => n.getClientRects().length > 0)
    // a control that is not on screen: the button of the folded view that holds it, or the loop step that shows it
    const away = step && foldedAway(document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`))
    const nodes = !step ? [] : away ? find(`fold-${away.dataset.fold}`)
      : find(step.target).length || !step.at ? find(step.target) : find(`step-${step.at}`)
    for (const node of document.querySelectorAll('.tour-target')) if (!nodes.includes(node)) node.classList.remove('tour-target')
    for (const node of nodes) node.classList.add('tour-target')
  }

  let shown = ''
  function update() {
    const { tutorial } = store.get()
    const next = tutorial ? `${tutorial.id}:${tutorial.step}:${tutorial.finished}:${tutorial.finished && changedDesign(store.get())}` : ''
    if (next !== shown) {
      shown = next
      const info = tutorial && TUTORIALS.find((t) => t.id === tutorial.id)!
      setText(heading, info ? `Tutorial: ${info.title}` : '')
      const held = content.contains(document.activeElement)
      content.replaceChildren(...(tutorial ? current() : []))
      coach.scrollTop = 0
      if (held && tutorial) heading.focus() // the button that had the focus is gone
      setText(announce, !info ? '' : tutorial.finished
        ? (tutorial.step >= info.steps.length ? 'Tutorial complete.' : 'Tutorial left.')
        : `Step ${tutorial.step + 1} of ${info.steps.length}: ${info.steps[tutorial.step]!.text}`)
    }
    coach.hidden = !tutorial
    updateGauge()
    updateList()
    outline()
  }

  store.subscribe((s) => {
    const next = advance(s)
    if (!next) return update()
    const done = next.finished && !s.tutorialsDone.includes(next.id) ? [...s.tutorialsDone, next.id] : s.tutorialsDone
    store.set({ tutorial: next, tutorialsDone: done })
  })
  // targets can be rebuilt by other views after this one ran: outline again once they have
  store.subscribe(() => queueMicrotask(outline))
  update()
}
