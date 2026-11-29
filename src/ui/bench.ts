// Test bench: fakes the physical world, kept apart from the settings (spec 5.5).
import { RANGES } from '../physics/types'
import type { Store } from '../state'
import { benchPresets, type PresetId } from '../twin/bench'
import { h, numberField, setText } from './dom'
import { disclosure } from './settings'

export function mountBench(el: HTMLElement, store: Store): void {
  const ids = Object.keys(benchPresets(store.get().session)) as PresetId[]
  const reason = h('p', { className: 'note', id: 'bench-reason' })
  const buttons = ids.map((id) => {
    const why = h('small', { id: `bench-why-${id}` })
    const button = h('button', {
      type: 'button', 'data-tour': `bench-${id}`, 'aria-describedby': `bench-reason bench-why-${id}`,
      onclick: () => {
        const preset = benchPresets(store.get().session)[id]
        if (!preset.disabled) store.dispatch(preset.action)
      },
    })
    return { id, button, why }
  })

  const values = { driftCep: 0, driftCeo: 0, loss: 0 }
  const injections = (['driftCep', 'driftCeo', 'loss'] as const).map((key) => {
    const field = numberField(key, () => values[key], (v) => { values[key] = v })
    const inject = h('button', {
      type: 'button',
      onclick: () => {
        const v = values[key]
        store.dispatch({ type: 'disturb', ...(key === 'driftCep' ? { cep: v } : key === 'driftCeo' ? { ceo: v } : { loss: v }) })
      },
    }, `Inject: ${RANGES[key].label}`)
    return { field, inject }
  })

  const block = disclosure(store, 'bench', 'Test bench',
    h('p', { className: 'note' }, 'Simulated disturbances of the mock hardware.'), reason,
    h('div', { className: 'presets' }, ...buttons.map((b) => h('div', {}, b.button, b.why))),
    disclosure(store, 'bench-values', 'More settings', ...injections.flatMap((i) => [i.field.el, i.inject])))
  el.append(block)

  const update = () => {
    const s = store.get()
    el.hidden = s.mode !== 'experimental'
    ;(block as HTMLDetailsElement).open = s.moreOpen.includes('bench') // a mission can open it
    const presets = benchPresets(s.session)
    const reasons = new Set(Object.values(presets).map((p) => p.disabled))
    const shared = reasons.size === 1 ? [...reasons][0] : undefined
    setText(reason, shared ?? '')
    for (const { id, button, why } of buttons) {
      const { label, disabled } = presets[id]
      setText(button, label)
      button.setAttribute('aria-disabled', String(disabled !== undefined))
      setText(why, shared === undefined ? disabled ?? '' : '')
    }
    const offline = s.session.status !== 'ready' && s.session.status !== 'running'
    for (const { field, inject } of injections) { field.update(); inject.setAttribute('aria-disabled', String(offline)) }
  }
  store.subscribe(update)
  update()
}
