import { defineConfig, devices } from '@playwright/test'

/**
 * Browser checks: build the app, start it with its server on a throwaway local database, and click
 * through pages in Chromium. Every test loads made-up data from e2e/fixtures (never real budget data).
 */
const PORT = 8788

export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.e2e.ts',
  // The tests share one local database, so run them one at a time.
  workers: 1,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: { baseURL: `http://localhost:${PORT}`, trace: 'off' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 } } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: [
      'npm run build',
      'npx wrangler d1 migrations apply DB --local --persist-to .wrangler/e2e',
      `npx wrangler dev --port ${PORT} --var REQUIRE_ACCESS:false --persist-to .wrangler/e2e`,
    ].join(' && '),
    url: `http://localhost:${PORT}/api/me`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    env: { WRANGLER_SEND_METRICS: 'false' },
  },
})
