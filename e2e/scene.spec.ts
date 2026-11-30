import type { Page } from '@playwright/test'
import { expect, holdSimulation, mode, numberInput, primary, test } from './app'

const canvas = (page: Page) => page.locator('.viewport canvas')
/** The canvas alone: the HTML labels over it are hidden so that they cannot make a blank canvas look drawn. */
const picture = async (page: Page) => {
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
  return canvas(page).screenshot({ style: '.overlay { visibility: hidden !important }' })
}
const colours = (page: Page, png: Buffer) => page.evaluate(async (base64) => {
  const image = new Image()
  image.src = `data:image/png;base64,${base64}`
  await image.decode()
  const c = document.createElement('canvas')
  c.width = image.width; c.height = image.height
  const ctx = c.getContext('2d')!
  ctx.drawImage(image, 0, 0)
  const data = ctx.getImageData(0, 0, c.width, c.height).data
  const seen = new Set<string>()
  for (let i = 0; i < data.length; i += 12) seen.add(`${data[i]! >> 2},${data[i + 1]! >> 2},${data[i + 2]! >> 2}`)
  return seen.size
}, png.toString('base64'))

test('the canvas draws in each view, field layer and camera', async ({ page }) => {
  test.slow()
  const shots = new Map<string, Buffer>()
  for (const camera of ['Perspective', 'Top', 'Gap']) {
    await page.getByRole('group', { name: 'Camera' }).getByRole('button', { name: camera }).click()
    for (const view of ['Shape', 'Field', 'Charges']) {
      await page.getByRole('group', { name: 'View' }).getByRole('button', { name: view }).click()
      const png = await picture(page)
      expect(await colours(page, png), `${camera} ${view}`).toBeGreaterThan(5)
      shots.set(`${camera} ${view}`, png)
    }
    expect(shots.get(`${camera} Shape`)!.equals(shots.get(`${camera} Field`)!), camera).toBe(false)
  }
  expect(shots.get('Perspective Shape')!.equals(shots.get('Top Shape')!)).toBe(false)
  await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Field' }).click()
  for (const layer of ['reference', 'induced', 'enhancement']) {
    await page.getByLabel('Field layer').selectOption(layer)
    expect(await colours(page, await picture(page)), layer).toBeGreaterThan(5)
  }
  await expect(page.getByText('Enhancement does not depend on time')).toBeVisible()
  await expect(page.getByLabel('Time (fs)')).toBeDisabled()
  await expect(page.locator('[data-tour="play"]')).toBeDisabled()
})

test('changing Gap changes the image', async ({ page }) => {
  const before = await picture(page)
  await numberInput(page, 'gap').fill('55')
  await expect(page.locator('.labels')).toContainText('55.0 nm gap')
  expect((await picture(page)).equals(before)).toBe(false)
})

test('moving the time line changes the Field image', async ({ page }) => {
  await holdSimulation(page)
  await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Field' }).click()
  await expect(page.locator('.legend')).toContainText('Estimated')
  await expect(page.getByText('Illustration of the emission rate, not trajectories.')).toBeVisible()
  const before = await picture(page)
  await page.getByLabel('Time (fs)').fill('1.9')
  await expect(page.locator('.clock')).toHaveText('1.9 fs')
  expect((await picture(page)).equals(before)).toBe(false)
})

test('play moves the time line and pause stops it', async ({ page }) => {
  await page.locator('[data-tour="play"]').click()
  await expect(page.locator('.clock')).not.toHaveText('0.0 fs')
  await page.locator('[data-tour="play"]').click()
  const stopped = await page.locator('.clock').textContent()
  await page.waitForTimeout(300)
  await expect(page.locator('.clock')).toHaveText(stopped!)
})

test('charges show both signs and Experimental says the model is not measured', async ({ page }) => {
  await holdSimulation(page)
  await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Charges' }).click()
  await expect(page.locator('.label3d.sign:visible')).toHaveText(['+', '−'])
  await mode(page, 'Experimental')
  await expect(page.locator('.scene-status')).toHaveText('Model, not measured')
  await expect(canvas(page)).toHaveAttribute('aria-label', /Model, not measured/)
})

test('keyboard orbits and zooms the focused view, double-click resets', async ({ page }) => {
  const home = await picture(page)
  await canvas(page).focus()
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('+')
  await canvas(page).blur()
  const moved = await picture(page)
  expect(moved.equals(home)).toBe(false)
  await canvas(page).dblclick()
  await canvas(page).blur()
  expect((await picture(page)).equals(moved)).toBe(false)
})

test('without WebGL a message replaces the view and the workspace still works', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return /webgl/i.test(type) ? null : (original as (...a: unknown[]) => unknown).call(this, type, ...rest)
    } as typeof original
  })
  await page.reload()
  await expect(page.getByText('3D view unavailable in this browser. Charts and controls still work.')).toBeVisible()
  await expect(canvas(page)).toHaveCount(0)
  await numberInput(page, 'gap').fill('25')
  await expect(page.locator('[data-tour="step-antenna"]')).toContainText('25 nm gap')
  await expect(page.locator('.chart-panel canvas').first()).toHaveAttribute('aria-label', /from/)
  await mode(page, 'Experimental')
  await primary(page).click()
  await expect(primary(page)).toHaveText('Start experiment', { timeout: 3000 })
})

test('a lost WebGL context is explained', async ({ page }) => {
  await canvas(page).evaluate((el) => (el as HTMLCanvasElement).getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext())
  await expect(page.getByText('3D view unavailable in this browser. Charts and controls still work.')).toBeVisible()
  await numberInput(page, 'gap').fill('25')
  await expect(page.locator('[data-tour="step-antenna"]')).toContainText('25 nm gap')
})

// Runs only in the headed Chrome project (see playwright.config.ts).
test('@headed the view holds at least 30 frames per second while playing', async ({ page }, info) => {
  const gpu = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2')!
    const debug = gl.getExtension('WEBGL_debug_renderer_info')
    return String(gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
  })
  const frames = () => canvas(page).evaluate((el) => Number((el as HTMLElement).dataset.frames))
  const rates: string[] = []
  for (const view of ['Shape', 'Field', 'Charges']) {
    await page.getByRole('group', { name: 'View' }).getByRole('button', { name: view }).click()
    await page.locator('[data-tour="play"]').click()
    await page.waitForTimeout(500)
    const start = await frames(), from = Date.now()
    await page.waitForTimeout(3000)
    const rate = ((await frames()) - start) / ((Date.now() - from) / 1000)
    await page.locator('[data-tour="play"]').click()
    rates.push(`${view} ${rate.toFixed(1)} fps`)
    expect(rate, `${view} on ${gpu}`).toBeGreaterThanOrEqual(30)
  }
  const summary = `${rates.join(', ')} — ${gpu}`
  info.annotations.push({ type: 'frame rate', description: summary })
  console.log(summary)
})
