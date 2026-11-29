import { defineConfig, devices } from '@playwright/test'

const viewport = { width: 1440, height: 900 }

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
    { name: 'chromium', grepInvert: /@headed/, use: { ...devices['Desktop Chrome'], viewport } },
    { name: 'msedge', grepInvert: /@headed/, use: { ...devices['Desktop Edge'], channel: 'msedge', viewport } },
    { name: 'firefox', grepInvert: /@headed/, use: { ...devices['Desktop Firefox'], viewport } },
    // the frame rate is only meaningful with a real window and the real GPU
    { name: 'chrome-headed', grep: /@headed/, use: { ...devices['Desktop Chrome'], channel: 'chrome', headless: false, viewport } },
  ],
})
