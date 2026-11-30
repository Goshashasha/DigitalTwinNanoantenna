import { defineConfig, devices } from '@playwright/test'

const viewport = { width: 1440, height: 900 }
const browsers = {
  chromium: { ...devices['Desktop Chrome'], viewport },
  msedge: { ...devices['Desktop Edge'], channel: 'msedge', viewport },
  firefox: { ...devices['Desktop Firefox'], viewport },
}
const rest = /@headed|@timing/

// Runs against the built phz-twin.html through file://: build first.
export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  fullyParallel: true,
  reporter: 'list',
  retries: 0,
  workers: 2,
  use: { trace: 'retain-on-failure' },
  projects: [
    ...Object.entries(browsers).map(([name, use]) => ({ name, grepInvert: rest, use })),
    // the frame rate is only meaningful with a real window and the real GPU
    { name: 'chrome-headed', grep: /@headed/, use: { ...devices['Desktop Chrome'], channel: 'chrome', headless: false, viewport } },
    // Durations depend on the load: measured one at a time, each project after the one before it.
    // Alone: npx playwright test --project=timing-firefox --no-deps
    ...Object.entries(browsers).map(([name, use], i, all) => ({
      name: `timing-${name}`, grep: /@timing/, use, workers: 1,
      dependencies: i ? [`timing-${all[i - 1]![0]}`] : [...Object.keys(browsers), 'chrome-headed'],
    })),
  ],
})
