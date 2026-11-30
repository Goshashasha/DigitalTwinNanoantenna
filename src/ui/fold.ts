// A view folds down to a thin bar that holds only its name; what is folded is remembered.
import type { FoldId, Store } from '../state'
import { h, setText } from './dom'

const LABELS: Record<FoldId, string> = { loop: 'Twin loop', settings: 'Settings', scene: '3D view', charts: 'Charts' }

/** The button that folds el, to be placed in the part of el that stays. styles.css hides the rest. */
export function foldButton(store: Store, id: FoldId, el: HTMLElement): HTMLElement {
  const label = LABELS[id]
  const button = h('button', {
    type: 'button', className: 'fold', 'data-tour': `fold-${id}`, 'aria-label': label,
    onclick: () => {
      const { folded } = store.get()
      store.set({ folded: folded.includes(id) ? folded.filter((x) => x !== id) : [...folded, id] })
    },
  })
  el.dataset.fold = id
  const update = () => {
    const folded = store.get().folded.includes(id)
    el.classList.toggle('folded', folded)
    button.setAttribute('aria-expanded', String(!folded))
    button.title = `${folded ? 'Show' : 'Hide'} ${label}`
    setText(button, folded ? `▶ ${label}` : '▼')
  }
  store.subscribe(update)
  update()
  return button
}
