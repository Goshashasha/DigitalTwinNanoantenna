import type { Page } from '@playwright/test'
import { expect, tabTo, test } from './app'

test.use({ seen: false }) // a first visit

const STOPS = [
  ['about 1 m', 'A laser sends pulses of a few millionths of a billionth of a second.'],
  ['about 1 mm', 'Light is guided to a circuit.'],
  ['about 1 µm', 'Two gold triangles sit in its path.'],
  ['about 10 nm', 'The field concentrates and pushes electrons across. The current reveals the phase of the light.'],
] as const
const dialog = (page: Page) => page.getByRole('dialog')
const button = (page: Page, name: string) => dialog(page).getByRole('button', { name, exact: true })
const frame = async (page: Page) => {
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
  return page.locator('.viewport canvas').screenshot({ style: '.intro { visibility: hidden !important }' })
}

test('first visit opens it, reload after Skip does not, the Help panel reopens it', async ({ page }) => {
  await expect(dialog(page)).toBeVisible()
  await button(page, 'Skip').click()
  await expect(dialog(page)).toBeHidden()
  await page.reload()
  await expect(page.locator('[data-tour="primary"]')).toBeVisible()
  await expect(dialog(page)).toBeHidden()
  await page.getByRole('button', { name: 'Help', exact: true }).click()
  await page.getByRole('button', { name: 'Watch the 3D introduction' }).click()
  await expect(dialog(page)).toContainText(STOPS[0][1])
})

test('keyboard only through the four stops and Start the first tutorial', async ({ page }) => {
  await expect(button(page, 'Next')).toBeFocused()
  for (const [scale, sentence] of STOPS) {
    await expect(dialog(page)).toContainText(scale)
    await expect(dialog(page)).toContainText(sentence)
    await tabTo(page, button(page, 'Next'))
    await page.keyboard.press('Enter')
  }
  await expect(dialog(page)).toContainText('the current is compared with a model')
  await expect(button(page, 'Open the workspace')).toBeVisible()
  await tabTo(page, button(page, 'Start the first tutorial'))
  await page.keyboard.press('Enter')
  await expect(dialog(page)).toBeHidden()
  await expect(page.locator('#app')).toHaveAttribute('data-tutorial', 'basics')
  await page.reload()
  await expect(dialog(page)).toBeHidden()
})

test('arrow keys move between the stops and Escape leaves', async ({ page }) => {
  await page.keyboard.press('ArrowRight')
  await expect(dialog(page)).toContainText(STOPS[1][1])
  await page.keyboard.press('ArrowLeft')
  await expect(dialog(page)).toContainText(STOPS[0][1])
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toBeHidden()
  await page.reload()
  await expect(dialog(page)).toBeHidden()
})

test('the workspace behind cannot be reached while it is open', async ({ page }) => {
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab')
    expect(await page.evaluate(() => !document.activeElement || document.activeElement === document.body || !!document.activeElement.closest('.intro'))).toBe(true)
  }
})

/**
 * Records, from inside the page, a thumbnail of every picture the view renders from now on. The travel lasts
 * about a second, which a screenshot taken from outside cannot be sure to catch.
 */
async function recordPictures(page: Page) {
  await page.locator('.viewport canvas').evaluate((el) => {
    const canvas = el as HTMLCanvasElement
    const seen: string[] = []
    ;(window as unknown as { pictures: string[] }).pictures = seen
    const small = document.createElement('canvas')
    small.width = 96; small.height = 60
    const ctx = small.getContext('2d')!
    // runs right after the render that bumped the counter, while the drawing buffer is still there
    new MutationObserver(() => { ctx.drawImage(canvas, 0, 0, small.width, small.height); seen.push(small.toDataURL()) })
      .observe(canvas, { attributeFilter: ['data-frames'] })
  })
  return () => page.evaluate(() => (window as unknown as { pictures: string[] }).pictures)
}

test('with motion, the picture travels after Next', async ({ page }) => {
  const first = await frame(page)
  const pictures = await recordPictures(page)
  await button(page, 'Next').click()
  await page.waitForTimeout(1800)
  const seen = await pictures()
  const final = seen.at(-1)!
  // intermediate pictures exist: neither the one right after the click nor the one it ends on
  expect(seen.filter((p) => p !== seen[0] && p !== final).length, `${seen.length} pictures`).toBeGreaterThan(0)
  expect((await frame(page)).equals(first)).toBe(false)
})

test('with reduced motion no frame differs 300 ms after Next', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  let previous = await frame(page)
  for (let stop = 1; stop < 4; stop++) {
    await button(page, 'Next').click()
    await page.waitForTimeout(300)
    const early = await frame(page)
    await page.waitForTimeout(1300)
    expect((await frame(page)).equals(early), `stop ${stop + 1}`).toBe(true)
    expect(early.equals(previous), `stop ${stop + 1} is a new picture`).toBe(false)
    previous = early
  }
})

test('Skip is visible at each stop', async ({ page }) => {
  for (let page_ = 0; page_ < 5; page_++) {
    await expect(button(page, 'Skip')).toBeInViewport()
    if (page_ < 4) await button(page, 'Next').click()
  }
})

test('without WebGL the four texts still show', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return /webgl/i.test(type) ? null : (original as (...a: unknown[]) => unknown).call(this, type, ...rest)
    } as typeof original
  })
  await page.reload()
  for (const [, sentence] of STOPS) {
    await expect(dialog(page)).toContainText(sentence)
    await button(page, 'Next').click()
  }
  await button(page, 'Open the workspace').click()
  await expect(dialog(page)).toBeHidden()
})
