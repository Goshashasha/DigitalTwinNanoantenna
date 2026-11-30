import type { Page } from '@playwright/test'
import { expect, holdSimulation, mode, numberInput, panel, primary, recordPrimary, step, tabTo, test } from './app'

async function startExperiment(page: Page) {
  await mode(page, 'Experimental')
  await expect(primary(page)).toHaveText('Connect antenna')
  const labels = await recordPrimary(page)
  await primary(page).click()
  await expect(primary(page)).toHaveText('Start experiment', { timeout: 3000 })
  expect(await labels()).toContainEqual({ text: 'Calibrating…', disabled: true })
  await primary(page).click()
  await expect(primary(page)).toHaveText('Stop experiment')
}
const bench = async (page: Page, id: string) => {
  const preset = page.locator(`[data-tour="bench-${id}"]`)
  if (!(await preset.isVisible())) await page.getByText('Test bench', { exact: true }).click()
  await preset.click()
}

test('connect, start, frequency drift is corrected, stop', async ({ page }) => {
  await startExperiment(page)
  await bench(page, 'frequency')
  await expect(page.locator('.log')).toContainText('Mock laser correction: CEO deviation 4.0 Hz', { timeout: 4000 })
  await expect(step(page, 'decision')).toContainText('1 correction')
  await primary(page).click()
  await expect(primary(page)).toHaveText('Start experiment')
})

test('severe wear → Safe Pause; reload; button is still "Service antenna"; service; start', async ({ page }) => {
  await startExperiment(page)
  await bench(page, 'severe-wear')
  await expect(primary(page)).toHaveText('Service antenna', { timeout: 4000 })
  await expect(page.getByRole('alert')).toContainText('Safe Pause')
  await page.reload()
  await mode(page, 'Experimental')
  await expect(primary(page)).toHaveText('Service antenna')
  await primary(page).click()
  await expect(primary(page)).toHaveText('Start experiment', { timeout: 3000 })
  await expect(page.getByRole('alert')).toBeEmpty()
  await primary(page).click()
  await expect(primary(page)).toHaveText('Stop experiment')
})

test('typing "" , "-" and "999" in Gap keeps 10 and shows the accepted range', async ({ page }) => {
  const gap = numberInput(page, 'gap')
  const range = page.getByText('Enter a value between 3 and 60 nm')
  const kept = async () => {
    await expect(range).toBeVisible()
    await expect(step(page, 'antenna')).toContainText('10 nm gap')
    await gap.blur()
    await expect(gap).toHaveValue('10')
    await expect(range).toBeHidden()
  }
  await gap.fill('')
  await kept()
  await gap.fill('')
  await gap.pressSequentially('-')
  await kept()
  await gap.fill('999')
  await kept()
})

test('typing 9-9-9 in Gap and leaving, or pressing Escape, restores the value it had', async ({ page }) => {
  const gap = numberInput(page, 'gap')
  const antenna = step(page, 'antenna')
  const retype = async (text: string) => {
    await gap.focus()
    await page.keyboard.press('ControlOrMeta+a')
    await gap.pressSequentially(text)
  }
  await retype('999') // "9" is in range and applies while typing, "999" is not
  await expect(page.getByText('Enter a value between 3 and 60 nm')).toBeVisible()
  await gap.blur()
  await expect(gap).toHaveValue('10')
  await expect(antenna).toContainText('10 nm gap')
  await expect(gap.locator('xpath=following-sibling::input[@type="range"]')).toHaveValue('10')

  await retype('999')
  await page.keyboard.press('Escape')
  await expect(gap).toHaveValue('10')
  await expect(gap).toBeFocused()
  await expect(antenna).toContainText('10 nm gap')
  await expect(page.getByText('Enter a value between 3 and 60 nm')).toBeHidden()

  await retype('25') // a valid entry stays
  await page.keyboard.press('Escape')
  await gap.blur()
  await expect(gap).toHaveValue('25')
  await expect(antenna).toContainText('25 nm gap')
})

const settings: [mode: 'Modeling' | 'Experimental', step: string, targets: string[]][] = [
  ['Modeling', 'laser', ['#field-lambda', '#field-duration', '#field-cep', '#field-energy', '#field-pol', '#field-rep']],
  ['Modeling', 'antenna', ['#field-gap', '#field-length', '#field-material', '#field-radius', '#field-wear', '#field-pulses', 'text=Exposure time']],
  ['Modeling', 'current', ['text=Response amplitude']],
  ['Experimental', 'laser', ['#field-targetCep', '#field-targetCeo', 'text=Repetition rate']],
  ['Experimental', 'antenna', ['#field-asset', 'text=Health', 'text=Recorded pulses', 'text=Record history']],
  ['Experimental', 'current', ['text=Predicted amplitude', 'text=Measured amplitude (mock)', 'text=Difference, RMS over predicted']],
  ['Experimental', 'twin', ['text=Calibration age', '[data-tour="calibrate"]', '#field-interval']],
  ['Experimental', 'decision', ['#field-tolCep', '#field-tolCeo', 'text=Corrections', '#field-warn', '#field-critical']],
]

test('every setting of spec table 5.3 is reachable in at most two clicks after choosing a mode', async ({ page }) => {
  test.setTimeout(90_000) // some thirty reloads
  await holdSimulation(page) // none of them needs to compute
  for (const [name, id, targets] of settings) {
    for (const target of targets) {
      await page.evaluate(() => localStorage.setItem('phz-prefs-v1', JSON.stringify({ introSeen: true })))
      await page.reload()
      await mode(page, name)
      let clicks = 0
      await step(page, id).click(); clicks++
      const wanted = page.locator('.settings').locator(target).first()
      if (!(await wanted.isVisible())) {
        const closed = page.locator('.settings details', { has: page.locator(target) }).first()
        await closed.locator('summary').click(); clicks++
      }
      await expect(wanted, `${name} ${id} ${target}`).toBeVisible()
      expect(clicks).toBeLessThanOrEqual(2)
    }
  }
})

test('Modeling twin and decision steps explain themselves and lead to Experimental', async ({ page }) => {
  await step(page, 'twin').click()
  await expect(page.locator('.settings')).toContainText('no physical antenna')
  await page.getByRole('button', { name: 'Go to Experimental' }).click()
  await expect(primary(page)).toHaveText('Connect antenna')
})

test('no horizontal scroll at 1280, columns stacked at 900', async ({ page }) => {
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  for (const name of ['Modeling', 'Experimental'] as const) {
    await mode(page, name)
    await page.setViewportSize({ width: 1280, height: 800 })
    expect(await overflow()).toBeLessThanOrEqual(0)
    const [left, center] = [(await page.locator('.left').boundingBox())!, (await page.locator('.center').boundingBox())!]
    expect(center.x).toBeGreaterThanOrEqual(left.x + left.width)
    await page.setViewportSize({ width: 900, height: 800 })
    expect(await overflow()).toBeLessThanOrEqual(0)
    const boxes = await Promise.all(['.left', '.center', '.right'].map(async (c) => (await page.locator(c).boundingBox())!))
    expect(boxes[1]!.y).toBeGreaterThanOrEqual(boxes[0]!.y + boxes[0]!.height - 1)
    expect(boxes[2]!.y).toBeGreaterThanOrEqual(boxes[1]!.y + boxes[1]!.height - 1)
  }
})

test('keyboard only: reach mode, steps, settings, primary action, File menu', async ({ page }) => {
  const experimental = page.getByRole('button', { name: 'Experimental', exact: true })
  await tabTo(page, experimental)
  await page.keyboard.press('Enter')
  await expect(primary(page)).toHaveText('Connect antenna')
  const file = page.getByRole('button', { name: 'File' })
  await tabTo(page, file)
  await page.keyboard.press('Enter')
  await tabTo(page, page.getByRole('button', { name: 'Export design' }))
  await page.keyboard.press('Escape')
  await expect(file).toBeFocused()
  await expect(page.getByRole('button', { name: 'Export design' })).toBeHidden()
  await tabTo(page, step(page, 'decision'))
  await page.keyboard.press('Enter')
  const tolerance = numberInput(page, 'tolCep')
  await tabTo(page, tolerance)
  await page.keyboard.press('ArrowUp')
  await expect(tolerance).toHaveValue('6')
  await tabTo(page, primary(page))
  await page.keyboard.press('Enter')
  await expect(primary(page)).toHaveText('Start experiment', { timeout: 3000 })
  await expect(primary(page)).toBeFocused()
  const outline = await primary(page).evaluate((el) => getComputedStyle(el).outlineStyle)
  expect(outline).not.toBe('none')
})

test('import of a wrong file shows the reason and keeps the design', async ({ page }) => {
  await numberInput(page, 'gap').fill('18')
  const load = async (content: string) => {
    await page.getByRole('button', { name: 'File' }).click()
    const chooser = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: 'Import design' }).click()
    await (await chooser).setFiles({ name: 'wrong.json', mimeType: 'application/json', buffer: Buffer.from(content) })
  }
  await load('{"design":{"gap":2}}')
  await expect(page.locator('.notice').filter({ hasText: 'Import refused' })).toContainText('design.gap')
  await load('not json')
  await expect(page.locator('.notice').filter({ hasText: 'Import refused' })).toContainText('not valid JSON')
  await expect(numberInput(page, 'gap')).toHaveValue('18')
})

test('exported design can be imported again; register opens a new antenna', async ({ page }) => {
  await numberInput(page, 'gap').fill('21')
  await page.getByRole('button', { name: 'File' }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export design' }).click()
  const path = await (await download).path()
  await primary(page).click()
  await expect(numberInput(page, 'gap')).toHaveValue('10')
  await page.getByRole('button', { name: 'File' }).click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Import design' }).click()
  await (await chooser).setFiles(path)
  await expect(numberInput(page, 'gap')).toHaveValue('21')
  await page.getByRole('button', { name: 'File' }).click()
  await page.getByRole('button', { name: 'Register design as a new antenna' }).click()
  await expect(page.locator('#field-asset')).toHaveValue('ANT-003')
})

test('a Safe Pause set in another tab reaches this one and is not erased', async ({ page, context }) => {
  await startExperiment(page)
  const other = await context.newPage()
  await other.goto(page.url())
  await startExperiment(other)
  await bench(other, 'severe-wear')
  await expect(primary(other)).toHaveText('Service antenna', { timeout: 4000 })
  await expect(primary(page)).toHaveText('Service antenna', { timeout: 4000 })
  await page.reload()
  await mode(page, 'Experimental')
  await expect(primary(page)).toHaveText('Service antenna')
})

test('digits align in columns', async ({ page }) => {
  await page.evaluate(() => document.fonts.ready)
  const widths = await page.evaluate(() => ['1111111111', '0000000000', '8888888888'].map((text) => {
    const span = document.createElement('span')
    span.textContent = text
    document.body.append(span)
    const width = span.getBoundingClientRect().width
    span.remove()
    return width
  }))
  expect(await page.evaluate(() => document.fonts.check('13px "Atkinson Hyperlegible Next"'))).toBe(true)
  expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(0.5)
})

test('every computed value in the settings carries its provenance', async ({ page }) => {
  await holdSimulation(page)
  const badges = (label: string) => page.locator('.settings .line', { hasText: label }).locator('.badge')
  await step(page, 'current').click()
  for (const label of ['Response amplitude', 'Response at the selected CEP', 'Local field at the pulse centre'])
    await expect(badges(label), label).toHaveText('Estimated')
  await mode(page, 'Experimental')
  await step(page, 'current').click()
  await expect(badges('Predicted amplitude')).toHaveText('Estimated')
  await expect(badges('Measured amplitude (mock)')).toHaveText('Mock measured')
  await expect(badges('Difference, RMS over predicted')).toHaveText('Mock measured')
  await step(page, 'antenna').click()
  await expect(badges('Health')).toHaveText('Mock measured')
  await expect(badges('Recorded pulses')).toHaveText('Mock measured')
})

test('typing a threshold moves the other one only for the value finally entered', async ({ page }) => {
  await mode(page, 'Experimental')
  await step(page, 'decision').click()
  await page.locator('.settings').getByText('More settings').click()
  const warn = numberInput(page, 'warn'), critical = numberInput(page, 'critical')
  const retype = async (text: string) => {
    await critical.focus()
    await page.keyboard.press('ControlOrMeta+a')
    await critical.pressSequentially(text)
    await critical.blur()
  }
  await retype('100') // passes through "10", below the service threshold of 15
  await expect(critical).toHaveValue('100'); await expect(warn).toHaveValue('15')
  await retype('999') // invalid: both come back
  await expect(critical).toHaveValue('100'); await expect(warn).toHaveValue('15')
  await retype('12') // really below: the service threshold moves under it
  await expect(critical).toHaveValue('12'); await expect(warn).toHaveValue('11')
})

test('typing a target during an experiment applies only the value finally entered', async ({ page }) => {
  await mode(page, 'Experimental')
  await primary(page).click()
  await expect(primary(page)).toHaveText('Start experiment', { timeout: 3000 })
  await primary(page).click()
  await step(page, 'laser').click()
  const target = numberInput(page, 'targetCeo')
  await target.focus()
  await page.keyboard.press('ControlOrMeta+a')
  await target.pressSequentially('150', { delay: 600 }) // "1" and "15" stay on screen through several ticks
  await expect(page.locator('.events')).not.toContainText('Mock laser correction')
  await page.keyboard.press('Enter')
  await expect(page.locator('.events')).toContainText('target 150.0 Hz', { timeout: 4000 })
  await expect(page.locator('.events').getByText('Mock laser correction')).toHaveCount(1)
})

test('the page never scrolls, whatever the window, the mode, the panel and the tutorial', async ({ page }) => {
  const sizes = [[1440, 900], [1366, 620], [1280, 560], [1920, 950]] as const
  const still = async () => {
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height })
      await page.mouse.move(5, 5)
      await page.mouse.wheel(0, 600)
      expect(await page.evaluate(() => [document.documentElement.scrollHeight - innerHeight, document.documentElement.scrollTop, document.body.scrollTop]), `${width}x${height}`).toEqual([0, 0, 0])
    }
  }
  await still()
  for (const id of ['numbers', 'log', 'help', 'tutorial'] as const) { await panel(page, id); await still() }
  await page.getByRole('button', { name: 'Start: The laser drifts' }).click()
  await panel(page, 'help')
  await still()
})

test('header buttons open one panel at a time, and the 3D view takes the room when none is open', async ({ page }) => {
  const width = async () => (await page.locator('.center').boundingBox())!.width
  const narrow = await width()
  await panel(page, 'numbers')
  await expect(page.locator('.metrics')).toBeVisible()
  await expect(page.locator('.tutorial-list')).toBeHidden()
  await page.reload()
  await expect(page.locator('.metrics')).toBeVisible() // remembered
  await page.getByRole('button', { name: 'Close panel' }).click()
  await expect(page.locator('.right')).toBeHidden()
  await expect(page.locator('[data-tour="panel-numbers"]')).toBeFocused()
  expect(await width()).toBeGreaterThan(narrow + 250)
  await panel(page, 'log')
  await expect(page.locator('.events')).toBeVisible()
})

test('every view folds to its name, gives its room to the others and stays folded', async ({ page }) => {
  const fold = (id: string) => page.locator(`[data-tour="fold-${id}"]`)
  const box = async (selector: string) => (await page.locator(selector).boundingBox())!
  const before = { scene: await box('.scene'), charts: await box('.charts'), center: await box('.center') }
  await fold('charts').click()
  await expect(page.locator('.chart-panel')).toBeHidden()
  expect((await box('.scene')).height).toBeGreaterThan(before.scene.height + 150)
  await fold('charts').click()
  await fold('scene').click()
  await expect(page.locator('.viewport')).toBeHidden()
  await expect(fold('scene')).toBeFocused()
  expect((await box('.charts')).height).toBeGreaterThan(before.charts.height + 150)
  await fold('settings').click()
  await expect(primary(page)).toBeHidden()
  expect((await box('.center')).width).toBeGreaterThan(before.center.width + 200)
  await fold('loop').click()
  await expect(page.locator('.step-value').first()).toBeHidden()
  await expect(step(page, 'laser')).toBeVisible() // the steps can still be chosen
  expect((await box('.center')).y).toBeLessThan(before.center.y - 20)
  await page.reload()
  for (const id of ['loop', 'settings', 'scene']) await expect(fold(id)).toHaveAttribute('aria-expanded', 'false')
  await expect(fold('charts')).toHaveAttribute('aria-expanded', 'true')
  await fold('scene').click()
  await expect(page.locator('.labels')).toContainText('10.0 nm gap')
})

test('a tutorial opens the folded views, and Show me where opens the one folded since', async ({ page }) => {
  await page.locator('[data-tour="fold-scene"]').click()
  await page.getByRole('button', { name: 'Start: First steps' }).click()
  await expect(page.locator('[data-tour="play"]')).toBeVisible()
  await page.locator('[data-tour="fold-scene"]').click()
  await expect(page.locator('[data-tour="fold-scene"]')).toHaveClass(/tour-target/)
  await page.getByRole('button', { name: 'Show me where' }).click()
  await expect(page.locator('[data-tour="play"]')).toBeFocused()
})
