// Right column: one panel at a time, opened by its button in the header. No panel: the 3D view takes the room.
import { PANELS, type PanelId, type Store } from '../state'
import { h, setText } from './dom'

const LABELS: Record<PanelId, string> = { tutorial: 'Tutorial', numbers: 'Key numbers', log: 'Event log', help: 'Help' }

export function mountPanels(store: Store, actions: HTMLElement, views: Record<PanelId, HTMLElement>): HTMLElement {
  const buttons = PANELS.map((id) => ({
    id,
    button: h('button', {
      type: 'button', 'data-tour': `panel-${id}`, 'aria-controls': 'panel',
      onclick: () => store.set({ panel: store.get().panel === id ? null : id }),
    }, LABELS[id]),
  }))
  actions.append(h('div', { role: 'group', 'aria-label': 'Panels', className: 'segmented' }, ...buttons.map((b) => b.button)))

  const title = h('h2')
  const close = h('button', {
    type: 'button', 'aria-label': 'Close panel',
    onclick: () => {
      const { panel } = store.get()
      store.set({ panel: null })
      buttons.find((b) => b.id === panel)?.button.focus() // the button that had the focus is gone
    },
  }, '✕')
  const body = h('div', { className: 'panel-body' }, ...PANELS.map((id) => views[id]))
  const el = h('section', { id: 'panel', className: 'panel' }, h('div', { className: 'panel-head' }, title, close), body)

  let shown: PanelId | null | undefined
  const update = () => {
    const { panel } = store.get()
    if (panel === shown) return
    shown = panel
    el.hidden = panel === null
    for (const { id, button } of buttons) {
      button.setAttribute('aria-expanded', String(id === panel))
      button.classList.toggle('open', id === panel)
    }
    for (const id of PANELS) views[id].hidden = id !== panel
    if (panel) setText(title, LABELS[panel])
    body.scrollTop = 0
  }
  store.subscribe(update)
  update()
  return el
}
