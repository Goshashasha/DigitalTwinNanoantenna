// Everything visible is reachable with Tab, and shows where the focus is (spec 5.11).
import type { Page } from '@playwright/test'
import { expect, mode, primary, test } from './app'

/** Numbers the visible, enabled controls under the selector and returns their descriptions. */
const mark = (page: Page, selector: string) => page.evaluate((root) => {
  document.querySelectorAll('details').forEach((d) => { d.open = true })
  document.querySelectorAll('[data-kb]').forEach((n) => n.removeAttribute('data-kb'))
  const found = [...document.querySelectorAll<HTMLElement>(root)].flatMap((area) =>
    [...area.querySelectorAll<HTMLElement>('button, input, select, summary, canvas[tabindex]')])
    .filter((n) => n.tabIndex >= 0 && !(n as HTMLInputElement).disabled && n.getClientRects().length > 0 && !n.closest('[hidden]'))
  return found.map((n, i) => {
    n.dataset.kb = String(i)
    return `${n.tagName.toLowerCase()} ${(n.getAttribute('aria-label') ?? n.textContent ?? n.id).slice(0, 40)} ${n.id}`
  })
}, selector)

/** Tabs forward, noting which marked controls get the focus and any that show no focus mark. */
async function walk(page: Page, expected: string[], presses: number) {
  const reached = new Set<number>()
  const unmarked: string[] = []
  for (let i = 0; i < presses && reached.size < expected.length; i++) {
    await page.keyboard.press('Tab')
    const at = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null
      if (!el?.dataset.kb) return null
      const style = getComputedStyle(el)
      return { index: Number(el.dataset.kb), visible: style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0 }
    })
    if (!at) continue
    reached.add(at.index)
    if (!at.visible) unmarked.push(expected[at.index]!)
  }
  expect(expected.filter((_, i) => !reached.has(i)), 'not reached').toEqual([])
  expect(unmarked, 'no visible focus').toEqual([])
}

for (const name of ['Modeling', 'Experimental'] as const) {
  test(`${name}: the whole page is reachable by keyboard with a visible focus`, async ({ page }) => {
    if (name === 'Experimental') {
      await mode(page, name)
      await primary(page).click()
      await expect(primary(page)).toHaveText('Start experiment', { timeout: 3000 })
    }
    const expected = await mark(page, '#app')
    expect(expected.length).toBeGreaterThan(25)
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await page.locator('header h1').click() // the Tab order starts from the top
    await walk(page, expected, expected.length * 2 + 20)
  })

  test(`${name}: the settings of every step are reachable by keyboard`, async ({ page }) => {
    test.slow()
    if (name === 'Experimental') await mode(page, name)
    for (const id of ['laser', 'antenna', 'current', 'twin', 'decision']) {
      await page.locator(`[data-tour="step-${id}"]`).focus()
      await page.keyboard.press('Enter')
      const expected = await mark(page, '.settings')
      if (expected.length) await walk(page, expected, 40)
    }
  })
}
