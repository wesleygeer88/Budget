import { defineConfig, devices } from '@playwright/test'

/**
 * Browser checks: build the app, start it with its server on throwaway local databases, and click through it in
 * Chromium. Everything is made up (see e2e/app.ts); real data is never used.
 *
 * Checks run a few at a time. Each one that runs at the same time has its own copy of the app on its own port with
 * its own database, so they can't get in each other's way.
 *
 * E2E_WORKERS     how many run at once (2 on GitHub, 3 here)
 * E2E_SKIP_BUILD  use the app as last built
 * E2E_ROOT        check the app in another folder (say, an older version)
 */

// The house is in Eastern time; checking in that time zone catches mix-ups between local and UTC dates.
process.env.TZ = 'America/New_York'

const PORT = Number(process.env.E2E_PORT ?? 8788)
const WORKERS = Number(process.env.E2E_WORKERS ?? (process.env.CI ? 2 : 3))
const at = (i: number) => `http://localhost:${PORT + i}/api/me`

const servers = Array.from({ length: WORKERS }, (_, i) => ({
  command: [
    i ? `node ${import.meta.dirname}/e2e/wait.mjs ${at(0)}` : process.env.E2E_SKIP_BUILD ? 'true' : 'npm run build',
    `npx wrangler d1 migrations apply DB --local --persist-to .wrangler/e2e/${PORT + i}`,
    `npx wrangler dev --port ${PORT + i} --var REQUIRE_ACCESS:false --persist-to .wrangler/e2e/${PORT + i}`,
  ].join(' && '),
  cwd: process.env.E2E_ROOT ?? import.meta.dirname,
  url: at(i),
  reuseExistingServer: !process.env.CI,
  timeout: 180_000,
  env: { WRANGLER_SEND_METRICS: 'false' },
}))

export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.e2e.ts',
  workers: WORKERS,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: { trace: 'off', actionTimeout: 6000, locale: 'en-US', timezoneId: 'America/New_York' },
  projects: [
    { name: 'computer', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 } }, grepInvert: /@phone/ },
    { name: 'phone', use: { ...devices['Pixel 7'] }, grepInvert: /@computer/ },
  ],
  webServer: servers,
})
