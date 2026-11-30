import { RANGES, type Provenance } from '../physics/types'

export const PROVENANCE: Record<Provenance, string> = { estimated: 'Estimated', simulated: 'Simulated (2D)', 'mock-measured': 'Mock measured' }
/** Where a value comes from. The badge names an origin, not a progress: it stays as long as the value does. */
export const ORIGIN: Record<Provenance, string> = {
  estimated: 'A quick calculation: the field is read in a table of earlier simulations, the current comes from a simplified emission law.',
  simulated: "Computed for this exact design by solving Maxwell's equations on a flat (2D) grid. Never checked against a real antenna, so not validated.",
  'mock-measured': 'Made up by the mock hardware. No instrument is connected.',
}
/** The badge of a value. */
export const badge = (tag: string, p: Provenance) => h(tag, { className: 'badge', 'data-provenance': p, title: ORIGIN[p] }, PROVENANCE[p])

/** Creates an element. Hyphenated keys, role and for are attributes; the rest are properties. */
export function h(tag: string, props: object = {}, ...children: (Node | string)[]): HTMLElement {
  const el = document.createElement(tag)
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined) continue
    if (key.includes('-') || key === 'role' || key === 'for') el.setAttribute(key, String(value))
    else (el as unknown as Record<string, unknown>)[key] = value
  }
  el.append(...children)
  return el
}

/** Writes only on change, so live regions announce once. */
export const setText = (el: Element, text: string) => { if (el.textContent !== text) el.textContent = text }

export type View = { el: HTMLElement; update(): void }

/**
 * Label, number box and slider for one ranged value. Keeps the last valid value while the text is invalid;
 * leaving the field, or Escape, with invalid text brings back the value it had when it got the focus.
 * onRelease: applies only the value finally entered or the place where the slider is let go, because the
 * values on the way would act on a running experiment.
 */
export function numberField(key: keyof typeof RANGES, get: () => number, set: (v: number) => void, onRelease = false): View {
  const { label, unit, min, max, step } = RANGES[key]
  const id = `field-${key}`
  const shared = { min: String(min), max: String(max), step: String(step) }
  const number = h('input', { type: 'number', id, ...shared, inputMode: 'decimal', 'aria-describedby': `${id}-error` }) as HTMLInputElement
  const range = h('input', { type: 'range', ...shared, 'aria-label': unit ? `${label} (${unit}) slider` : `${label} slider` }) as HTMLInputElement
  const error = h('p', { id: `${id}-error`, className: 'field-error', hidden: true }, `Enter a value between ${min} and ${max}${unit && ` ${unit}`}`)
  const el = h('div', { className: 'field', 'data-tour': key },
    h('label', { for: id }, label, h('span', { className: 'unit' }, unit)), number, range, error)
  const shown = () => String(Math.round(get() * 1000) / 1000)
  let bad = false
  let dragging = false
  const invalid = (now: boolean) => { bad = now; error.hidden = !now; number.setAttribute('aria-invalid', String(now)) }

  let before = get()
  // digits typed on the way to an invalid entry ("9" of "999") were applied: undo them
  const leave = () => {
    if (bad && !onRelease && number.isConnected) set(before)
    invalid(false)
    number.value = shown()
    range.value = String(get())
  }
  number.addEventListener('focus', () => { before = get() })
  number.addEventListener('keydown', (e) => { if (e.key === 'Escape' && (bad || (onRelease && number.value !== shown()))) { e.preventDefault(); leave() } })

  number.addEventListener('input', () => {
    const value = Number(number.value)
    const ok = number.value.trim() !== '' && Number.isFinite(value) && value >= min && value <= max
    invalid(!ok)
    if (ok && !onRelease) set(value)
    if (ok) range.value = number.value
  })
  if (onRelease) {
    number.addEventListener('change', () => { if (!bad) set(Number(number.value)) })
    range.addEventListener('change', () => { dragging = false; set(Number(range.value)) })
  }
  number.addEventListener('blur', leave)
  range.addEventListener('input', () => {
    invalid(false)
    if (onRelease) { dragging = true; number.value = range.value } else { set(Number(range.value)); number.value = shown() }
  })

  const update = () => {
    if (dragging) return
    if (document.activeElement === number) { if (!onRelease) range.value = String(get()); return }
    number.value = shown()
    invalid(false)
    range.value = String(get())
  }
  update()
  return { el, update }
}

/** Label and read-only value. */
export function readLine(label: string, value: () => string): View {
  const out = h('span', { className: 'value' })
  const el = h('div', { className: 'line' }, h('span', {}, label), out)
  const update = () => setText(out, value())
  update()
  return { el, update }
}

export function download(name: string, content: unknown): void {
  const url = URL.createObjectURL(new Blob([JSON.stringify(content, null, 2)], { type: 'application/json' }))
  h('a', { href: url, download: name }).click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
