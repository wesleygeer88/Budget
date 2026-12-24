import { DatabaseSync } from 'node:sqlite'
import { globSync, readFileSync } from 'node:fs'
import { test as base, expect, type APIRequestContext, type Locator, type Page, type TestInfo } from '@playwright/test'
import { NOT_YET } from './situations/not-yet'

export { expect }
export type { Locator, Page } from '@playwright/test'

/** Two made-up people sharing the app. Tests are signed in as Will; the `ann` fixture is Ann's own browser. */
export const WILL = 'will.tester@example.com'
export const ANN = 'ann.tester@example.com'
const signedIn = (email: string) => ({ 'cf-access-authenticated-user-email': email })

const PORT = Number(process.env.E2E_PORT ?? 8788)
const portOf = (info: TestInfo) => PORT + info.parallelIndex

/** Today (or a number of days from it) as YYYY-MM-DD, in the browser's time zone. */
export function day(n = 0): string {
  const d = new Date()
  d.setHours(12)
  d.setDate(d.getDate() + n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
/** This month (or a number of months from it) as YYYY-MM. */
export function month(n = 0): string {
  const d = new Date()
  const i = d.getFullYear() * 12 + d.getMonth() + n
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`
}
/** "2027-01" → "January 2027". */
export const monthName = (m: string, opts: Intl.DateTimeFormatOptions = { month: 'long', year: 'numeric' }) =>
  new Date(Number(m.slice(0, 4)), Number(m.slice(5)) - 1, 1).toLocaleDateString('en-US', opts)

type Row = Record<string, unknown>
let seq = 0
export const id = (what = 'x') => `${what}-${Date.now().toString(36)}-${++seq}`

/** Sets up made-up data and reads back what the server saved. */
export class App {
  request: APIRequestContext
  private file: string
  constructor(request: APIRequestContext, port: number) {
    this.request = request
    const root = process.env.E2E_ROOT ?? '.'
    const file = globSync(`${root}/.wrangler/e2e/${port}/v3/d1/miniflare-D1DatabaseObject/*.sqlite`).find((f) => !f.includes('metadata'))
    if (!file) throw new Error(`No test database for port ${port}. Is something else running on that port?`)
    this.file = file
  }

  /** Run SQL straight on this test's throwaway database. */
  sql(statement: string, ...values: (string | number | null)[]): Row[] {
    const db = new DatabaseSync(this.file)
    try {
      db.exec('PRAGMA busy_timeout = 5000')
      return db.prepare(statement).all(...values) as Row[]
    } finally {
      db.close()
    }
  }

  /** Empty the throwaway database (every section). */
  clear() {
    const db = new DatabaseSync(this.file)
    try {
      db.exec('PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = OFF')
      const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]
      const keep = /^(sqlite_|_cf_|d1_)|_version$|^house_categories$/
      db.exec('BEGIN')
      for (const { name } of tables) if (!keep.test(name)) db.exec(`DELETE FROM ${name}`)
      for (const { name } of tables) if (/_version$/.test(name)) db.exec(`UPDATE ${name} SET v = v + 1`)
      db.exec('COMMIT')
    } finally {
      db.close()
    }
  }

  async send(method: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, data?: unknown, as = WILL): Promise<Row> {
    const r = await this.request[method](`/api${path}`, { data, headers: signedIn(as) })
    expect(r.ok(), `${method} ${path}: ${await r.text()}`).toBeTruthy()
    return r.json()
  }

  /** Load a budget: a fixture from e2e/fixtures by name, or the data itself. */
  async budget(data: string | object = 'budget') {
    const d = typeof data === 'string' ? JSON.parse(readFileSync(new URL(`./fixtures/${data}.json`, import.meta.url), 'utf8')) : data
    await this.send('post', '/budget/restore', { data: d })
  }

  /** Both people have opened the app before, so they can be assigned things. */
  async people() {
    await this.send('get', '/tasks', undefined, WILL)
    await this.send('get', '/tasks', undefined, ANN)
  }
  async project(name: string, more: Row = {}) {
    const p = { id: id('p'), name, position: ++seq, color: 'blue', ...more }
    await this.send('post', '/tasks/projects', p)
    return p
  }
  async task(content: string, more: Row = {}) {
    const t = { id: id('t'), content, position: ++seq, ...more }
    await this.send('post', '/tasks/items', t)
    return t
  }
  /** Tasks finished in the past: so many on each of the days (0 = today, 1 = yesterday), around noon there. */
  done(days: number[], many: number, more: { by?: string; project_id?: string } = {}) {
    for (const d of days)
      for (let i = 0; i < many; i++)
        this.sql(
          "INSERT INTO task_completions (id, task_id, content, project_id, completed_at, completed_by, closed_ids) VALUES (?, ?, ?, ?, ?, ?, '[]')",
          ...[id('c'), id('t'), `Thing ${d}.${i}`, more.project_id ?? null, new Date(`${day(-d)}T12:00:${String(i).padStart(2, '0')}`).toISOString(), more.by ?? WILL],
        )
  }
  tasks() {
    return this.send('get', '/tasks') as Promise<{ tasks: Row[]; projects: Row[]; sections: Row[]; labels: Row[]; completions: Row[]; people: Row[]; reminders: Row[] }>
  }
}

export const test = base.extend<{ app: App; ann: Page; crashes: string[] }>({
  baseURL: async ({}, provide, info) => provide(`http://localhost:${portOf(info)}`),
  extraHTTPHeaders: async ({}, provide) => provide(signedIn(WILL)),
  app: async ({ request }, provide, info) => {
    const app = new App(request, portOf(info))
    app.clear()
    await provide(app)
  },
  /** Ann's browser, on the same kind of device. */
  ann: async ({ browser, baseURL }, provide, info) => {
    const context = await browser.newContext({ ...info.project.use, baseURL, extraHTTPHeaders: signedIn(ANN) })
    await provide(await context.newPage())
    await context.close()
  },
  /** Fails the test if the page itself breaks (an error nothing caught). */
  crashes: [
    async ({ page }, provide) => {
      const crashes: string[] = []
      page.on('pageerror', (e) => crashes.push(e.message))
      await provide(crashes)
      expect(crashes, 'errors on the page').toEqual([])
    },
    { auto: true },
  ],
})

/** The app checks for the other person's changes when you come back to it; make it check now. */
export const comeBack = (page: Page) => page.evaluate(() => void document.dispatchEvent(new Event('visibilitychange')))

/** Drag something onto something else with the mouse; `at` is how far down it lands (0 = top, 1 = bottom). */
export async function drag(page: Page, from: Locator, to: Locator, at = 0.5) {
  const [a, b] = [(await from.boundingBox())!, (await to.boundingBox())!]
  await page.mouse.move(a.x + a.width / 3, a.y + a.height / 2)
  await page.mouse.down()
  await page.mouse.move(b.x + b.width / 3, b.y + b.height / 2 + 6, { steps: 8 })
  await page.mouse.move(b.x + b.width / 3, b.y + b.height * at, { steps: 4 })
  await page.mouse.up()
}

type Where = 'computer' | 'phone' | 'both'
type Args = Parameters<Parameters<typeof test>[2]>[0]
type Body = (args: Args, info: TestInfo) => Promise<void>

/**
 * One numbered real-life situation. docs/situations.md lists them all with their results. The ones the app can't do
 * yet are in situations/not-yet.ts and don't run, unless E2E_NOT_YET=1.
 */
export function situation(number: string, title: string, where: Where, body: (args: Args) => Promise<void>) {
  const run = NOT_YET.includes(number) && !process.env.E2E_NOT_YET ? test.fixme : test
  run(`${number} ${title}`, { tag: where === 'both' ? ['@situation'] : ['@situation', `@${where}`] }, body as Body)
}

/** Replace the whole budget with a made-up fixture from e2e/fixtures. */
export async function loadBudget(request: APIRequestContext, name = 'budget') {
  const data = JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'))
  const r = await request.post('/api/budget/restore', { data: { data } })
  expect(r.ok(), await r.text()).toBeTruthy()
}
