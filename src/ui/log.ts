// Event log of the active antenna.
import type { Store } from '../state'
import type { TwinEvent } from '../twin/session'
import { h } from './dom'

const line = (e: TwinEvent) => h('li', { 'data-kind': e.kind },
  h('time', { dateTime: e.time }, new Date(e.time).toLocaleTimeString()), ` ${e.text}`,
  ...(e.before ? [h('small', {}, `Before ${e.before}, target ${e.target}, command: ${e.command}, after ${e.after} (mock)`)] : []))

export function mountLog(el: HTMLElement, store: Store): void {
  const list = h('ol', { className: 'log' })
  el.append(h('p', { className: 'note' }, 'What happened to the active antenna, newest first.'), list)
  let shown: unknown = null
  const update = () => {
    const { mode, session } = store.get()
    const events = mode === 'experimental' ? session.record.events : undefined
    if (events === shown) return
    shown = events
    list.replaceChildren(...(events?.length
      ? events.map(line)
      : [h('li', {}, events ? 'No event yet.' : 'Events are recorded in Experimental mode.')]))
  }
  store.subscribe(update)
  update()
}
