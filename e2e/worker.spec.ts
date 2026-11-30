// A worker imported with ?worker&inline, built into a single file and opened by file://, answers.
import { expect, test } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

test('a worker starts from a single file opened by file:// and answers', async ({ page }, info) => {
  test.slow()
  const outDir = info.outputPath('probe')
  await build({
    configFile: false, logLevel: 'error', root: resolve('e2e/fixtures'), plugins: [viteSingleFile()],
    build: { outDir, emptyOutDir: true, rollupOptions: { input: resolve('e2e/fixtures/worker-probe.html') } },
  })
  const problems: string[] = []
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`console: ${m.text()}`) })
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`))
  page.on('request', (r) => { if (!/^(file|data|blob):/.test(r.url())) problems.push(`request: ${r.url()}`) })
  const workers: string[] = []
  page.on('worker', (w) => workers.push(w.url().slice(0, 5)))
  await page.goto(pathToFileURL(resolve(outDir, 'worker-probe.html')).href)
  await expect(page.locator('body')).toHaveAttribute('data-state', 'done', { timeout: 30000 })
  const body = await page.locator('body').evaluate((el) => ({ ...(el as HTMLElement).dataset }))
  console.log(`${info.project.name}: worker ${workers.join(',') || 'none'} ${JSON.stringify(body)}`)
  expect(body.error).toBeUndefined()
  expect(body.reply).toBe('7')
  expect(Number(body.steps)).toBeGreaterThan(1000)
  expect(Number(body.samples)).toBe(Number(body.steps))
  expect(Number(body.progress)).toBeGreaterThan(0)
  expect(workers.length).toBe(1)
  expect(problems).toEqual([])
})
