import type { Locator, Page } from '@playwright/test'
import { expect, numberInput, primary, step, tabTo, test } from './app'

const panel = (page: Page) => page.locator('.mission')
const action = (page: Page, name: string) => panel(page).getByRole('button', { name, exact: true })
const reduced = (page: Page) => page.emulateMedia({ reducedMotion: 'reduce' })

/**
 * Reaches the control by keyboard, forward or backward from the focus. Headless Firefox, once past the end of
 * a page, resumes at the last number field instead of the top, so Tab alone cannot count on wrapping.
 */
async function reach(page: Page, target: Locator) {
  const behind = await target.evaluate((el) => {
    const focus = document.activeElement
    return !!focus && focus !== document.body && !!(focus.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_PRECEDING)
  })
  await tabTo(page, target, 200, behind ? 'Shift+Tab' : 'Tab')
}
/** Reaches the control and activates it with Enter. */
async function press(page: Page, target: Locator) {
  await reach(page, target)
  await page.keyboard.press('Enter')
}
async function type(page: Page, key: string, value: string) {
  await reach(page, numberInput(page, key))
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type(value)
}
/** Selects a chart tab with the arrow keys (the tab list is one stop of the Tab order). */
async function chart(page: Page, name: string) {
  await reach(page, page.locator('[role="tab"][aria-selected="true"]'))
  for (let i = 0; i < 8; i++) {
    if ((await page.locator('[role="tab"][aria-selected="true"]').textContent()) === name) return
    await page.keyboard.press('ArrowRight')
  }
}
/** Waits for the step, then checks that the panel does not cover the outlined control. */
async function onStep(page: Page, number: number, of: number, target?: string) {
  await expect(panel(page)).toContainText(`Step ${number} of ${of}`, { timeout: 8000 })
  if (!target) return
  const outlined = page.locator(`.tour-target[data-tour="${target}"]`)
  await expect(outlined, `step ${number} outlines ${target}`).toBeVisible()
  const [a, b] = [(await panel(page).boundingBox())!, (await outlined.boundingBox())!]
  const overlap = a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
  expect(overlap, `panel over ${target}`).toBe(false)
}
const startMission = async (page: Page, title: string) => {
  await press(page, page.getByRole('button', { name: 'Missions', exact: true }))
  await press(page, action(page, `Start: ${title}`))
}

test('Tune the antenna, by keyboard, with reduced motion', async ({ page }) => {
  test.slow()
  await reduced(page)
  await numberInput(page, 'gap').fill('33')
  await startMission(page, 'Tune the antenna')
  await onStep(page, 1, 7, 'view-field')
  await press(page, page.locator('[data-tour="view-field"]'))
  await onStep(page, 2, 7, 'length')
  await chart(page, 'Spectrum')
  await type(page, 'length', '140')
  await page.keyboard.press('Enter') // the control is let go: the simulation of this antenna starts
  // only a simulation that has ended completes the step
  await expect(page.locator('.sim .badge')).toHaveText('Simulated, 2D, unvalidated', { timeout: 60000 })
  await onStep(page, 3, 7, 'gap')
  await type(page, 'gap', '8')
  await onStep(page, 4, 7, 'compare')
  await press(page, page.locator('[data-tour="compare"]'))
  await onStep(page, 5, 7, 'wear')
  await type(page, 'wear', '60')
  await onStep(page, 6, 7, 'tab-ageing')
  await chart(page, 'Ageing')
  await onStep(page, 7, 7)
  await press(page, step(page, 'laser'))
  await onStep(page, 7, 7, 'duration')
  await type(page, 'duration', '6')
  await chart(page, 'CEP response')
  await expect(panel(page)).toContainText('Mission complete')
  await expect(panel(page)).toContainText('Geometry decides the response')
  await expect(page.locator('.tour-target')).toHaveCount(0)
  await press(page, action(page, 'Restore my design'))
  await expect(panel(page)).toBeHidden()
  await press(page, step(page, 'antenna')) // the last step was done in the Laser settings
  await expect(numberInput(page, 'gap')).toHaveValue('33')
})

test('The laser drifts, by keyboard, with reduced motion', async ({ page }) => {
  test.slow()
  await reduced(page)
  await startMission(page, 'The laser drifts')
  await expect(page.locator('#field-asset')).toHaveValue('TRAINING')
  await onStep(page, 1, 4, 'primary')
  await press(page, primary(page))
  await onStep(page, 2, 4, 'primary')
  await press(page, primary(page))
  await onStep(page, 3, 4, 'bench-small-phase')
  await press(page, page.locator('[data-tour="bench-small-phase"]'))
  await onStep(page, 4, 4, 'bench-large-phase')
  await expect(step(page, 'decision')).toContainText('0 corrections')
  await press(page, page.locator('[data-tour="bench-large-phase"]'))
  await expect(panel(page)).toContainText('Mission complete', { timeout: 8000 })
  await press(page, action(page, 'Keep this design'))
  await expect(page.locator('#field-asset')).toHaveValue('ANT-001')
  await expect(page.locator('#field-asset option')).toHaveText(['ANT-001', 'ANT-002'])
})

test('The antenna ages, by keyboard, with reduced motion', async ({ page }) => {
  test.slow()
  await reduced(page)
  await startMission(page, 'The antenna ages')
  await onStep(page, 1, 7, 'primary')
  await press(page, primary(page))
  await onStep(page, 2, 7, 'primary')
  await press(page, primary(page))
  await onStep(page, 3, 7, 'bench-slight-wear')
  await press(page, page.locator('[data-tour="bench-slight-wear"]'))
  // the running experiment recalibrates by itself on the next second, which completes step 4
  await onStep(page, 5, 7, 'bench-severe-wear')
  await press(page, page.locator('[data-tour="bench-severe-wear"]'))
  await onStep(page, 6, 7, 'primary')
  await expect(page.getByRole('alert')).toContainText('Safe Pause')
  await press(page, primary(page))
  await onStep(page, 7, 7, 'primary')
  await press(page, primary(page))
  await expect(panel(page)).toContainText('Mission complete')
  expect(await page.evaluate(() => localStorage.getItem('phz-assets-v2') ?? '')).not.toContain('TRAINING')
})

test('a mission can be restarted, skipped and left', async ({ page }) => {
  await startMission(page, 'Tune the antenna')
  await page.locator('[data-tour="view-field"]').click()
  await onStep(page, 2, 7)
  await action(page, 'Restart').click()
  await onStep(page, 1, 7, 'view-field')
  await action(page, 'Skip mission').click()
  await expect(panel(page)).toContainText('Mission: The laser drifts')
  await action(page, 'Leave mission').click()
  await expect(panel(page)).toContainText('Mission left')
  await action(page, 'Restore my design').click()
  await expect(panel(page)).toBeHidden()
  await expect(page.locator('#field-asset')).toHaveValue('ANT-001')
  await page.getByRole('button', { name: 'Modeling', exact: true }).click() // restoring keeps the current mode
  await expect(numberInput(page, 'gap')).toHaveValue('10')
})

test('switching mode by hand leaves the mission with a notice', async ({ page }) => {
  await startMission(page, 'The laser drifts')
  await page.getByRole('button', { name: 'Modeling', exact: true }).click()
  await expect(page.locator('.notice').filter({ hasText: 'Mission left' })).toBeVisible()
  await expect(panel(page)).toContainText('Mission left')
  await expect(action(page, 'Restore my design')).toBeVisible()
})

test('Start the first mission from the introduction starts Tune the antenna', async ({ page }) => {
  await page.getByRole('button', { name: 'Help', exact: true }).click()
  for (let i = 0; i < 4; i++) await page.getByRole('dialog').getByRole('button', { name: 'Next', exact: true }).click()
  await page.getByRole('button', { name: 'Start the first mission' }).click()
  await expect(panel(page)).toContainText('Mission: Tune the antenna')
  await expect(panel(page).getByRole('heading', { name: 'Mission: Tune the antenna' })).toBeFocused()
  await expect(numberInput(page, 'gap')).toHaveValue('20')
})
