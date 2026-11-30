import { test as base, expect, type Locator, type Page } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export const APP = pathToFileURL(resolve('phz-twin.html')).href

/** A page that fails the test on any console error or network request. Introduction already seen by default. */
export const test = base.extend<{ seen: boolean; problems: string[] }>({
  seen: [true, { option: true }],
  problems: [async ({}, use) => { await use([]) }, { scope: 'test' }],
  page: async ({ page, seen, problems }, use) => {
    page.on('console', (m) => { if (m.type() === 'error') problems.push(`console: ${m.text()}`) })
    page.on('pageerror', (e) => problems.push(`page error: ${e.message}`))
    page.on('request', (r) => { if (!/^(file|data|blob):/.test(r.url())) problems.push(`request: ${r.url()}`) })
    if (seen)
      await page.addInitScript(() => {
        if (!localStorage.getItem('phz-prefs-v1')) localStorage.setItem('phz-prefs-v1', JSON.stringify({ introSeen: true }))
      })
    await page.goto(APP)
    await use(page)
    expect(problems).toEqual([])
  },
})
export { expect }

/**
 * Reloads with workers that never answer: the estimate stays on screen for the whole test. For checks of
 * estimated values, which a simulation finishing in the middle would replace.
 */
export async function holdSimulation(page: Page) {
  await page.addInitScript(() => { window.Worker = class { postMessage() {} terminate() {} } as unknown as typeof Worker })
  await page.reload()
}
export const mode = (page: Page, name: 'Modeling' | 'Experimental') => page.getByRole('button', { name, exact: true }).click()
export const step = (page: Page, id: string) => page.locator(`[data-tour="step-${id}"]`)
export const primary = (page: Page) => page.locator('[data-tour="primary"]')
/** Opens a panel of the right column, or closes it when it is open. */
export const panel = (page: Page, id: 'tutorial' | 'numbers' | 'log' | 'help') => page.locator(`[data-tour="panel-${id}"]`).click()
export const numberInput = (page: Page, key: string) => page.locator(`#field-${key}`)

/**
 * Records every text and disabled state the primary button takes from now on. States that last about a second
 * ("Calibrating…") are over before an outside poll can be sure to see them: install this before the click.
 */
export async function recordPrimary(page: Page) {
  type Seen = { text: string; disabled: boolean }
  await primary(page).evaluate((el) => {
    const button = el as HTMLButtonElement
    const seen: Seen[] = []
    ;(window as unknown as { primaryStates: Seen[] }).primaryStates = seen
    new MutationObserver(() => seen.push({
      text: button.textContent ?? '', disabled: button.disabled || button.getAttribute('aria-disabled') === 'true',
    })).observe(button, { attributes: true, childList: true, characterData: true, subtree: true })
  })
  return () => page.evaluate(() => (window as unknown as { primaryStates: Seen[] }).primaryStates)
}

/** Presses Tab (or the given key) until the locator has the focus. */
export async function tabTo(page: Page, target: Locator, limit = 80, key: 'Tab' | 'Shift+Tab' = 'Tab') {
  for (let i = 0; i < limit; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return
    await page.keyboard.press(key)
  }
  throw new Error(`not reachable by Tab: ${target}`)
}
