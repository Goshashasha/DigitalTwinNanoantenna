import type { Locator } from '@playwright/test'
import { expect, holdSimulation, mode, numberInput, primary, step, test } from './app'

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

test('Set as reference then Clear reference', async ({ page }) => {
  await holdSimulation(page)
  await page.getByRole('tab', { name: 'Spectrum' }).click()
  const canvas = page.locator(plots)
  await page.getByRole('button', { name: 'Set as reference' }).click()
  await page.locator('#field-gap').fill('30')
  await expect(canvas).toHaveAttribute('aria-label', /Reference from/)
  await expect(page.locator('.metrics')).toContainText(/vs reference -\d+\.\d\d×/) // a wider gap enhances less
  await page.getByRole('button', { name: 'Clear reference' }).click()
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

test('CEP response shows the literature check', async ({ page }) => {
  await holdSimulation(page)
  await page.getByRole('tab', { name: 'CEP response' }).click()
  const check = page.locator('.literature')
  await expect(check.locator('table')).toBeHidden()
  await check.getByText('Literature check').click()
  await expect(check).toContainText('106 fA')
  await expect(check).toContainText('1.3 pA, then 0.36 pA after degradation')
  await expect(check).toContainText('Different device, array of pairs on glass. Order of magnitude only.')
  await expect(page.locator(plots)).toHaveAttribute('aria-label', /CEP-sensitive|Current|fA/)
})

test('design map in current: progress, then a readout in current and a chosen cell', async ({ page }) => {
  await page.getByRole('tab', { name: 'Design map' }).click()
  await page.getByLabel('Map quantity').selectOption('current')
  const progress = page.locator('.map-progress')
  await expect(progress).toBeEmpty({ timeout: 20000 })
  const canvas = page.locator(plots)
  await expect(canvas).toHaveAttribute('aria-label', /CEP-sensitive current.*up to .*A/)
  await expect.poll(() => colours(canvas)).toBeGreaterThan(30)
  await canvas.focus()
  await expect(page.locator('.readout')).toContainText('Gap 11 nm, wavelength 1180 nm: CEP-sensitive current')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Enter')
  await expect(numberInput(page, 'gap')).toHaveValue('13')
  await page.getByRole('tab', { name: 'Pulse' }).click()
  await page.getByRole('tab', { name: 'Design map' }).click()
  await expect(page.getByLabel('Map quantity')).toHaveValue('current')
})

test('a 30 fs pulse says below 1 aA, in the loop, the key numbers and the map', async ({ page }) => {
  await holdSimulation(page)
  await step(page, 'laser').click()
  await numberInput(page, 'duration').fill('30')
  await expect(step(page, 'current')).toContainText('below 1 aA')
  await expect(page.locator('.metrics')).toContainText('below 1 aA')
  await page.getByRole('tab', { name: 'Design map' }).click()
  await page.getByLabel('Map quantity').selectOption('current')
  await expect(page.locator('.map-progress')).toBeEmpty({ timeout: 20000 })
  await expect(page.locator(plots)).toHaveAttribute('aria-label', /CEP-sensitive current.*(below 1 aA|up to)/)
})

test('dragging Duration for 3 s on the Ageing tab keeps at least 20 frames per second', async ({ page }) => {
  await page.getByRole('tab', { name: 'Ageing' }).click()
  await step(page, 'laser').click()
  const box = (await page.getByLabel('Duration (fs) slider').boundingBox())!
  const y = box.y + box.height / 2
  await page.mouse.move(box.x + box.width / 2, y)
  await page.mouse.down()
  await page.evaluate(() => {
    const w = window as unknown as { frames_: number; values: Set<string> }
    w.frames_ = 0
    w.values = new Set()
    document.addEventListener('input', (e) => w.values.add((e.target as HTMLInputElement).value))
    const count = () => { w.frames_++; requestAnimationFrame(count) }
    requestAnimationFrame(count)
  })
  const from = Date.now()
  for (let i = 0; Date.now() - from < 3000; i++) await page.mouse.move(box.x + box.width * (0.1 + 0.8 * Math.abs(((i % 60) / 30) - 1)), y)
  const seen = await page.evaluate(() => {
    const w = window as unknown as { frames_: number; values: Set<string> }
    return { frames: w.frames_, values: w.values.size }
  })
  const rate = seen.frames / ((Date.now() - from) / 1000)
  await page.mouse.up()
  expect(seen.values, 'the slider moved').toBeGreaterThan(10)
  expect(rate, `${rate.toFixed(1)} fps`).toBeGreaterThanOrEqual(20)
})
