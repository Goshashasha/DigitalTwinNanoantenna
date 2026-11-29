import type { Locator } from '@playwright/test'
import { expect, mode, primary, test } from './app'

/** Number of distinct colours in a 2D canvas, sampled. */
const colours = (canvas: Locator) => canvas.evaluate((el) => {
  const c = el as HTMLCanvasElement
  const data = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data
  const seen = new Set<string>()
  for (let i = 0; i < data.length; i += 16) seen.add(`${data[i]},${data[i + 1]},${data[i + 2]},${data[i + 3]}`)
  return seen.size
})
const plots = '.chart-panel canvas'

test('each modeling tab draws, arrow keys change the readout', async ({ page }) => {
  for (const name of ['Pulse', 'CEP response', 'Spectrum', 'Ageing']) {
    await page.getByRole('tab', { name }).click()
    const canvases = page.locator(plots)
    await expect(canvases).toHaveCount(name === 'Pulse' ? 2 : 1)
    for (const canvas of await canvases.all()) await expect.poll(() => colours(canvas)).toBeGreaterThan(8)
    const canvas = canvases.first()
    await canvas.focus()
    const readout = page.locator('.readout')
    await expect(readout).not.toBeEmpty()
    const before = await readout.textContent()
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowRight')
    await expect(readout).not.toHaveText(before!)
    await expect(canvas).toHaveAttribute('aria-label', /from/)
  }
})

test('experimental tabs draw: live with its dial, history with its timeline', async ({ page }) => {
  await mode(page, 'Experimental')
  await primary(page).click()
  await expect(primary(page)).toHaveText('Start experiment', { timeout: 3000 })
  for (const canvas of await page.locator(plots).all()) await expect.poll(() => colours(canvas)).toBeGreaterThan(8)
  await expect(page.locator('.dial-text')).toContainText('within')
  await page.locator(plots).first().focus()
  await expect(page.locator('.readout')).toContainText('Mock measured')
  await page.getByRole('tab', { name: 'History' }).click()
  await expect.poll(() => colours(page.locator(plots))).toBeGreaterThan(8)
  const mark = page.getByRole('button', { name: /Calibration:/ })
  await mark.focus()
  await expect(page.locator('.timeline-detail')).toContainText('Calibration')
})

test('design map: draws, arrows then Enter and a click choose gap and wavelength', async ({ page }) => {
  await page.getByRole('tab', { name: 'Design map' }).click()
  const canvas = page.locator(plots)
  await expect.poll(() => colours(canvas)).toBeGreaterThan(30)
  await canvas.focus()
  await expect(page.locator('.readout')).toContainText('Gap 10 nm, wavelength 1180 nm: enhancement')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('.readout')).toContainText('Gap 11 nm, wavelength 1200 nm')
  await page.keyboard.press('Enter')
  await expect(page.locator('#field-gap')).toHaveValue('11')
  const frame = (await canvas.boundingBox())!
  await page.mouse.click(frame.x + 30, frame.y + 12) // the title: not a cell
  await page.mouse.click(frame.x + 120, frame.y + 28) // the legend
  await expect(page.locator('#field-gap')).toHaveValue('11')
  await expect(page.locator('[data-tour="step-laser"]')).toContainText('1200 nm')
  const box = (await canvas.boundingBox())!
  await page.mouse.click(box.x + 53, box.y + box.height - 33) // lowest gap, shortest wavelength
  await expect(page.locator('#field-gap')).toHaveValue('3')
  await expect(page.locator('[data-tour="step-laser"]')).toContainText('700 nm')
})

test('tabs follow the arrow keys', async ({ page }) => {
  await page.getByRole('tab', { name: 'Pulse' }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('tab', { name: 'CEP response' })).toBeFocused()
  await expect(page.getByRole('tab', { name: 'CEP response' })).toHaveAttribute('aria-selected', 'true')
})

test('Compare then Clear comparison', async ({ page }) => {
  await page.getByRole('tab', { name: 'Spectrum' }).click()
  const canvas = page.locator(plots)
  await page.getByRole('button', { name: 'Compare' }).click()
  await page.locator('#field-gap').fill('30')
  await expect(canvas).toHaveAttribute('aria-label', /Reference from/)
  await expect(page.locator('.metrics')).toContainText('vs reference +20.0 nm')
  await page.getByRole('button', { name: 'Clear comparison' }).click()
  await expect(canvas).not.toHaveAttribute('aria-label', /Reference from/)
  await expect(page.locator('.metrics')).not.toContainText('vs reference')
})

test('dragging on the pulse chart moves the time cursor', async ({ page }) => {
  const canvas = page.locator(plots).first()
  const box = (await canvas.boundingBox())!
  const before = await canvas.screenshot()
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.75, box.y + box.height / 2)
  await page.mouse.up()
  await page.mouse.move(0, 0)
  expect((await canvas.screenshot()).equals(before)).toBe(false)
})
