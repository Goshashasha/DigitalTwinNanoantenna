// The 2D simulation in the built application: every wait is for a state, never for a delay.
import type { Page } from '@playwright/test'
import { expect, mode, numberInput, primary, step, test } from './app'

const SIMULATED = 'Simulated, 2D, unvalidated'
const panel = (page: Page) => page.locator('.sim')
const badge = (page: Page) => panel(page).locator('.badge')
const simulated = (page: Page) => expect(badge(page)).toHaveText(SIMULATED, { timeout: 90000 })
const bar = (page: Page) => panel(page).locator('progress')
const field = (page: Page) => page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Field' }).click()
const plane = (page: Page) => page.locator('.viewport canvas').getAttribute('data-field')
const enhancement = (page: Page) => page.locator('.metrics > div').filter({ hasText: 'Field enhancement' }).locator('dd').first()

test('the default design is simulated by itself, in workers, and the field plane takes the grid of the run', async ({ page }) => {
  test.slow()
  const workers: string[] = []
  page.on('worker', (w) => workers.push(w.url().slice(0, 5)))
  await field(page)
  await expect(badge(page)).toHaveText('Estimated')
  expect(await plane(page)).toBe('161|121|640|480')
  await page.reload()
  await simulated(page)
  expect(workers.slice(-3)).toEqual(['blob:', 'blob:', 'blob:'])
  await field(page)
  await expect.poll(() => plane(page)).toBe('122|85|610|425')
  await expect(page.locator('.legend .badge')).toHaveText(SIMULATED)
  await expect(page.getByLabel('Time (fs)')).toHaveAttribute('step', '0.5')
  await page.getByLabel('Time (fs)').focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('.clock')).toHaveText('0.5 fs')
  await expect(bar(page)).toBeHidden()
  await expect(page.locator('.assumptions')).toContainText('Simulated in 2D: the metal is uniform through its thickness.')
})

test('a progress bar during a run, then Refine, then both values', async ({ page }) => {
  test.slow()
  await simulated(page)
  const draft = (await enhancement(page).textContent())!
  const refine = panel(page).getByRole('button', { name: 'Refine' })
  await refine.click({ trial: true, timeout: 5000 }) // nothing over it: a mouse reaches it
  await refine.focus()
  await page.keyboard.press('Enter')
  await expect(panel(page)).toContainText('Simulating…')
  await expect(bar(page)).toBeVisible()
  await expect(refine).toHaveAttribute('aria-disabled', 'true')
  await expect(badge(page)).toHaveText(SIMULATED) // the draft stays on screen
  await expect(panel(page).locator('.sim-refined')).toHaveText(/^Refined: [\d.]+× \(draft [\d.]+×, [\d.]+ % difference\)$/, { timeout: 90000 })
  await expect(panel(page).locator('.sim-refined')).toContainText(`draft ${draft}`)
  await expect(panel(page).locator('.sim-refined')).toBeFocused()
  await expect(refine).toBeHidden()
})

test('dragging Gap during a run ends on the last value', async ({ page }) => {
  test.slow()
  await simulated(page)
  await numberInput(page, 'length').fill('260')
  await numberInput(page, 'length').press('Enter')
  await expect(bar(page)).toBeVisible()
  const box = (await page.getByLabel('Gap (nm) slider').boundingBox())!
  const y = box.y + box.height / 2
  await page.mouse.move(box.x + box.width * 0.2, y)
  await page.mouse.down()
  for (let i = 1; i <= 20; i++) await page.mouse.move(box.x + box.width * (0.2 + i * 0.02), y)
  await expect(badge(page)).toHaveText('Estimated') // the old run was stopped at once
  await expect(bar(page)).toBeHidden()
  await page.mouse.up()
  const gap = await numberInput(page, 'gap').inputValue()
  expect(Number(gap)).toBeGreaterThan(30)
  await simulated(page)
  await expect(step(page, 'antenna')).toContainText(`${gap} nm gap`)
  await expect(page.locator('.labels')).toContainText(`${Number(gap).toFixed(1)} nm gap`)
  await field(page)
  // the box of the run for this gap and length: 5 nm cells around 2 × 260 + gap
  const wide = 2 * Math.ceil((2 * 260 + Number(gap) + 160) / 5 / 2)
  await expect.poll(async () => (await plane(page))!.split('|')[0]).toBe(String(wide))
})

test('holding an arrow key on a slider starts one simulation, after the key is let go', async ({ page }) => {
  test.slow()
  await simulated(page)
  let workers = 0
  page.on('worker', () => workers++)
  await page.getByLabel('Length (nm) slider').focus()
  // as a held key repeats: key down again and again, one key up
  for (let i = 0; i < 25; i++) await page.keyboard.down('ArrowRight')
  await page.keyboard.up('ArrowRight')
  await expect(numberInput(page, 'length')).toHaveValue('245')
  await simulated(page)
  expect(workers).toBe(3)
})

test('Reset design simulates the design it brings back', async ({ page }) => {
  test.slow()
  // a visit that starts on another design: the default one has never been computed
  await numberInput(page, 'gap').fill('25')
  await page.reload()
  await simulated(page)
  await primary(page).click()
  await expect(numberInput(page, 'gap')).toHaveValue('10')
  await expect(badge(page)).toHaveText('Estimated')
  await simulated(page)
})

test('a 4 nm gap is unavailable, with the reason, and stays estimated', async ({ page }) => {
  await numberInput(page, 'gap').fill('4')
  await expect(panel(page)).toContainText('The gap is too small for the 2D mesh (under 5 nm).')
  await expect(badge(page)).toHaveText('Estimated')
  await expect(bar(page)).toBeHidden()
  await expect(panel(page).getByRole('button', { name: 'Refine' })).toBeHidden()
})

test('a worker that cannot start leaves the estimate, a sentence and the controls', async ({ page }) => {
  await page.addInitScript(() => { window.Worker = class { constructor() { throw new Error('blocked here') } } as unknown as typeof Worker })
  await page.reload()
  await expect(panel(page)).toContainText('The simulation could not run (blocked here).', { timeout: 20000 })
  await expect(badge(page)).toHaveText('Estimated')
  await expect(bar(page)).toBeHidden()
  await numberInput(page, 'gap').fill('25')
  await expect(step(page, 'antenna')).toContainText('25 nm gap')
  await field(page)
  await expect(page.locator('.legend')).toContainText('Estimated')
})

test('a worker that dies reports failed and keeps the estimate', async ({ page }) => {
  await page.addInitScript(() => {
    window.Worker = class {
      onerror: ((e: { message: string }) => void) | null = null
      postMessage() { setTimeout(() => this.onerror?.({ message: 'ran out of memory' }), 0) }
      terminate() {}
    } as unknown as typeof Worker
  })
  await page.reload()
  await expect(panel(page)).toContainText('The simulation could not run (ran out of memory).', { timeout: 20000 })
  await expect(badge(page)).toHaveText('Estimated')
})

test('spectrum, ageing, key numbers and design map keep estimates and simulations apart', async ({ page }) => {
  test.slow()
  await page.getByRole('tab', { name: 'Spectrum' }).click()
  await simulated(page)
  await expect(page.locator('.chart-panel canvas')).toHaveAttribute('aria-label', /Enhancement from/)
  await page.getByRole('button', { name: 'Compare' }).click()
  await numberInput(page, 'gap').fill('30')
  // estimated beside simulated: no difference, and the reference says what it is
  await expect(page.locator('.metrics')).toContainText('vs reference: not comparable, estimated and simulated')
  await expect(page.locator('.metrics')).not.toContainText(/vs reference [+−-]/)
  await expect(page.locator('.chart-panel canvas')).toHaveAttribute('aria-label', /Reference, simulated from/)
  await numberInput(page, 'gap').press('Enter')
  await simulated(page)
  await expect(page.locator('.metrics')).toContainText(/vs reference -\d+\.\d\d×/)
  await page.getByRole('tab', { name: 'Ageing' }).click()
  await expect(page.getByText('Interpolated from 2D simulations. Hypothetical wear. The signal does not fall steadily.')).toBeVisible()
  await page.getByRole('tab', { name: 'Design map' }).click()
  await expect(page.getByText('Interpolated from 2D simulations, extrapolated under 5 nm. Pick a design to simulate it.')).toBeVisible()
})

test('Experimental simulates the registered antenna when it is opened, and not at each tick', async ({ page }) => {
  test.slow()
  await simulated(page)
  await numberInput(page, 'gap').fill('20') // the Modeling design leaves the one of the antennas
  let workers = 0
  page.on('worker', () => workers++)
  await mode(page, 'Experimental')
  await simulated(page) // ANT-001 has the default design, already computed
  await primary(page).click()
  await expect(primary(page)).toHaveText('Start experiment', { timeout: 3000 })
  await primary(page).click()
  await step(page, 'current').click()
  await expect(page.locator('.settings .line', { hasText: 'Predicted amplitude' }).locator('.badge')).toHaveText('Estimated')
  await expect(page.locator('.events')).toContainText('Experiment started')
  await page.waitForTimeout(3500) // ticks go by: no state to wait for, nothing may happen
  expect(workers).toBe(0)
  await expect(badge(page)).toHaveText(SIMULATED)
})

// The two measurements below run alone: see the timing projects of playwright.config.ts.
test('@timing a draft of the default design takes at most 5 s', async ({ page }, info) => {
  test.slow() // three drafts and one refinement
  // from the page itself: the time between the first progress bar and the simulated badge
  await page.addInitScript(() => {
    let from = 0
    new MutationObserver((_, watch) => {
      const progress = document.querySelector<HTMLElement>('.sim progress')
      if (!progress) return
      if (!progress.hidden && !from) from = performance.now()
      if (from && document.querySelector('.sim .badge')!.getAttribute('data-provenance') === 'simulated') {
        watch.disconnect()
        ;(window as unknown as { draftSeconds: number }).draftSeconds = (performance.now() - from) / 1000
      }
    }).observe(document, { subtree: true, attributes: true, childList: true })
  })
  const times: number[] = []
  for (let i = 0; i < 3; i++) {
    await page.reload()
    const handle = await page.waitForFunction(() => (window as unknown as { draftSeconds?: number }).draftSeconds, null, { timeout: 90000 })
    times.push((await handle.jsonValue())!)
  }
  const summary = `draft of the default design: ${times.map((t) => t.toFixed(2)).join(', ')} s`
  info.annotations.push({ type: 'draft time', description: summary })
  console.log(`${info.project.name}: ${summary}`)
  expect(Math.max(...times)).toBeLessThanOrEqual(5)
  await panel(page).getByRole('button', { name: 'Refine' }).click()
  const from = Date.now()
  await expect(panel(page).locator('.sim-refined')).toContainText('Refined', { timeout: 90000 })
  console.log(`${info.project.name}: refine at the default design ${((Date.now() - from) / 1000).toFixed(1)} s; ${await panel(page).locator('.sim-refined').textContent()}`)
})

test('@timing the page keeps at least 20 frames per second during a run', async ({ page }, info) => {
  await simulated(page)
  await field(page)
  await panel(page).getByRole('button', { name: 'Refine' }).click() // the longest run of the default design
  await expect(bar(page)).toBeVisible()
  await page.locator('[data-tour="play"]').click()
  const { rate, seconds } = await page.evaluate(() => new Promise<{ rate: number; seconds: number }>((done) => {
    const from = performance.now()
    let frames = 0
    const count = () => {
      frames++
      const seconds = (performance.now() - from) / 1000
      if (seconds >= 3 || (document.querySelector('.sim progress') as HTMLElement).hidden) done({ rate: frames / seconds, seconds })
      else requestAnimationFrame(count)
    }
    requestAnimationFrame(count)
  }))
  console.log(`${info.project.name}: ${rate.toFixed(1)} frames per second over ${seconds.toFixed(1)} s of a refine run`)
  expect(seconds, 'the run lasted long enough to measure').toBeGreaterThan(1)
  expect(rate).toBeGreaterThanOrEqual(20)
})
