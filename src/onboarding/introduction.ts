// First-visit introduction: four stops from the lab to the gap, then why a twin is needed (spec 5.9).
import type { SceneControl } from '../scene/antenna'
import type { Store } from '../state'
import { h, setText } from '../ui/dom'
import { richText } from '../ui/explain'

const PAGES = [
  { title: 'Lab', scale: 'about 1 m', text: 'A laser sends pulses of a few millionths of a billionth of a second.' },
  { title: 'Chip', scale: 'about 1 mm', text: 'Light is guided to a circuit.' },
  { title: 'Waveguide crossing', scale: 'about 1 µm', text: 'Two gold triangles sit in its path.' },
  { title: 'Gap', scale: 'about 10 nm', text: 'The field concentrates and pushes electrons across. The current reveals the phase of the light.' },
  { title: 'Why a twin', scale: '', text: 'The antenna wears out and the laser drifts. Neither can be seen directly: the current is compared with a model to decide what to do.' },
]

export function mountIntroduction(el: HTMLElement, store: Store, scene: SceneControl | null): void {
  const title = h('h2', { id: 'intro-title' })
  const scale = h('p', { className: 'intro-scale' })
  const text = h('p', { className: 'intro-text' })
  const count = h('p', { className: 'note' })
  const body = h('div', { 'aria-live': 'polite' }, scale, title, text)
  const back = h('button', { type: 'button', onclick: () => go(page - 1) }, 'Back')
  const next = h('button', { type: 'button', className: 'primary', onclick: () => go(page + 1) }, 'Next')
  const first = h('button', { type: 'button', className: 'primary', onclick: () => leave(true) }, 'Start the first mission')
  const open = h('button', { type: 'button', onclick: () => leave(false) }, 'Open the workspace')
  const skip = h('button', { type: 'button', className: 'skip', onclick: () => leave(false) }, 'Skip')
  const card = h('div', { className: scene ? 'intro' : 'intro alone', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'intro-title', hidden: true },
    body, count, h('div', { className: 'intro-actions' }, skip, back, next, open, first))
  document.body.append(card)

  let page = 0
  let before: HTMLElement | undefined

  function go(to: number, animate = !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    if (to < 0 || to >= PAGES.length) return
    page = to
    const p = PAGES[page]!
    const closing = page === PAGES.length - 1
    setText(title, p.title)
    setText(scale, p.scale && `Scale: ${p.scale}`)
    text.replaceChildren(...richText(p.text))
    setText(count, closing ? '' : `Stop ${page + 1} of 4. Arrow keys also move between stops.`)
    back.hidden = page === 0
    next.hidden = closing
    first.hidden = open.hidden = !closing
    if (!closing) scene?.focusStop(page as 0 | 1 | 2 | 3, animate)
    // a hidden button drops the focus: hand it to the one that moves on
    if (!card.contains(document.activeElement) || (document.activeElement as HTMLElement).hidden) (closing ? first : next).focus()
  }

  function leave(startMission: boolean) {
    const s = store.get()
    store.set({
      introOpen: false, introSeen: true,
      ...(startMission && {
        mission: { id: 'tune' as const, step: 0, finished: false, baseline: { corrections: 0, elapsed: 0 },
          saved: { design: s.design, scenario: s.scenario, assetId: s.session.record.id } },
      }),
    })
  }

  document.addEventListener('keydown', (e) => {
    if (!store.get().introOpen) return
    if (e.key === 'Escape') { e.preventDefault(); leave(false) }
    if (e.key === 'ArrowRight') { e.preventDefault(); go(page + 1) }
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(page - 1) }
  })

  let shown = false
  const update = () => {
    const { introOpen, playing } = store.get()
    if (introOpen === shown) return
    shown = introOpen
    card.hidden = !introOpen
    el.inert = introOpen // nothing behind can be reached
    el.toggleAttribute('data-intro', introOpen)
    if (introOpen) {
      before = document.activeElement as HTMLElement | null ?? undefined
      if (playing) store.set({ playing: false })
      page = 0
      go(0, false)
      next.focus()
    } else {
      scene?.leaveIntro()
      if (before?.isConnected && before !== document.body) before.focus()
    }
  }
  store.subscribe(update)
  update()
}
