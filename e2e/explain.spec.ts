import { expect, holdSimulation, mode, panel, tabTo, test } from './app'

test('a term opens its definition on hover and focus, beside the word, and Escape closes it', async ({ page }) => {
  await panel(page, 'help')
  const term = page.locator('.sentences [data-term="gap"]')
  const popover = page.locator('#term-popover')
  await term.hover()
  await expect(popover).toBeVisible()
  await expect(popover).toContainText('Why it matters here')
  await expect(popover).toContainText('Source:')
  const [word, box] = [(await term.boundingBox())!, (await popover.boundingBox())!]
  expect(box.y >= word.y + word.height || box.y + box.height <= word.y).toBe(true)
  expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(1440)
  await page.mouse.move(0, 0)
  await expect(popover).toBeHidden()
  await term.focus()
  await expect(popover).toBeVisible()
  await expect(term).toHaveAttribute('aria-describedby', 'term-popover')
  await page.keyboard.press('Escape')
  await expect(popover).toBeHidden()
  await expect(term).toBeFocused()
})

test('every term is reachable by keyboard from the All terms list', async ({ page }) => {
  await panel(page, 'help')
  const summary = page.getByText('All terms', { exact: true })
  await tabTo(page, summary)
  await page.keyboard.press('Enter')
  await expect(page.locator('.glossary [data-term]')).toHaveCount(18)
  await tabTo(page, page.locator('.glossary [data-term="fowler-nordheim"]'))
  await expect(page.locator('#term-popover')).toContainText('tunnel')
})

test('the explanation follows the state', async ({ page }) => {
  await holdSimulation(page)
  await expect(page.locator('.sentences')).toContainText('at or beyond 1800 nm')
  await mode(page, 'Experimental')
  await expect(page.locator('.sentences')).toContainText('Connect antenna')
})
