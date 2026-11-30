// One primary action that follows the state (spec 5.4).
import { DEFAULT_DESIGN, DEFAULT_SCENARIO } from '../physics/types'
import { simulate, type Store } from '../state'
import type { Status } from '../twin/session'
import { h, setText } from './dom'

const BY_STATUS: Record<Status, { label: string; action?: 'connect' | 'start' | 'stop' | 'service' }> = {
  disconnected: { label: 'Connect antenna', action: 'connect' },
  calibrating: { label: 'Calibrating…' },
  ready: { label: 'Start experiment', action: 'start' },
  running: { label: 'Stop experiment', action: 'stop' },
  'safe-pause': { label: 'Service antenna', action: 'service' },
}

export function mountPrimary(el: HTMLElement, store: Store): void {
  const button = h('button', {
    type: 'button', className: 'primary', 'data-tour': 'primary',
    onclick: () => {
      const { mode, session } = store.get()
      if (mode === 'modeling') {
        store.set({ design: { ...DEFAULT_DESIGN }, scenario: { ...DEFAULT_SCENARIO } })
        return simulate(store)
      }
      const { action } = BY_STATUS[session.status]
      if (action) store.dispatch({ type: action })
    },
  })
  el.append(button)
  const update = () => {
    const { mode, session } = store.get()
    const waiting = mode === 'experimental' && session.status === 'calibrating'
    setText(button, mode === 'modeling' ? 'Reset design' : BY_STATUS[session.status].label)
    // aria-disabled keeps the keyboard focus on the button during the calibration second
    button.setAttribute('aria-disabled', String(waiting))
  }
  store.subscribe(update)
  update()
}
