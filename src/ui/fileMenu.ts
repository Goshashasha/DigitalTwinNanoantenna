// File menu: export and import live here only.
import { designFile, parseDesign } from '../storage/records'
import { registerDesign, simulate, type Store } from '../state'
import { download, h } from './dom'

export function mountFileMenu(el: HTMLElement, store: Store): void {
  const picker = h('input', { type: 'file', accept: '.json,application/json', hidden: true }) as HTMLInputElement
  const toggle = h('button', { type: 'button', 'aria-expanded': 'false', 'aria-controls': 'file-menu' }, 'File')
  const item = (label: string, run: () => void) =>
    h('li', {}, h('button', { type: 'button', onclick: () => { close(true); run() } }, label))
  const menu = h('menu', { id: 'file-menu', hidden: true },
    item('Export design', () => download('design.json', designFile(store.get().design, store.get().scenario))),
    item('Import design', () => picker.click()),
    item('Export antenna record', () => {
      const { record } = store.get().session
      download(`${record.id}.json`, record)
    }),
    item('Register design as a new antenna', () => registerDesign(store)))

  function close(refocus = false) {
    menu.hidden = true
    toggle.setAttribute('aria-expanded', 'false')
    if (refocus) toggle.focus()
  }
  toggle.addEventListener('click', () => {
    if (!menu.hidden) return close()
    menu.hidden = false
    toggle.setAttribute('aria-expanded', 'true')
  })
  const wrapper = h('div', { className: 'file' }, toggle, menu, picker)
  wrapper.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) { e.preventDefault(); close(true) } })
  wrapper.addEventListener('focusout', (e) => { if (!wrapper.contains(e.relatedTarget as Node | null)) close() })
  document.addEventListener('pointerdown', (e) => { if (!wrapper.contains(e.target as Node)) close() })

  picker.addEventListener('change', async () => {
    const file = picker.files?.[0]
    picker.value = '' // the same file can be chosen again
    if (!file) return
    let content: unknown
    try {
      content = JSON.parse(await file.text())
    } catch {
      return store.set({ notice: `Import refused: ${file.name} is not valid JSON.` })
    }
    const parsed = parseDesign(content)
    if (!parsed.ok) return store.set({ notice: `Import refused: ${parsed.reason}.` })
    store.set({ ...parsed.value, notice: `Design imported from ${file.name} into Modeling.` })
    simulate(store)
  })
  el.append(wrapper)
}
