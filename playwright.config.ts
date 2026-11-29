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
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport } },
    { name: 'msedge', use: { ...devices['Desktop Edge'], channel: 'msedge', viewport } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'], viewport } },
  ],
})
