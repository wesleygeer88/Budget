import { ANN, comeBack, day, expect, id, month, monthName, situation, WILL, type App, type Page } from '../app'
import { book, txn } from './book'

/** Every page of the app, with something on it. */
export const PAGES = [
  '/budget/month', '/budget/transactions', '/budget/banks', '/budget/banks/b-car', '/budget/import', '/budget/close', '/budget/history', '/budget/setup',
  '/tasks/today', '/tasks/inbox', '/tasks/upcoming', '/tasks/browse', '/tasks/search?q=water', '/tasks/completed', '/tasks/labels', '/tasks/assigned', '/tasks/deleted',
  '/routines', '/routines/all', '/routines/week', '/routines/stats', '/routines/new',
  '/house', '/house/things', '/house/info', '/house/maintenance', '/house/jobs', '/house/contractors', '/house/utilities', '/house/deleted',
  '/help', '/help/new',
]

/** A little of everything, with some long names, so each page has something to show. */
async function lived(app: App) {
  await app.people()
  await app.budget(book({ txns: [txn(day(), 96.31, 'Grocery run with a rather long store name, Springfield Market #1142', 's-gro'), txn(day(), 142.5, 'Electric bill', 's-ele')] }))
  const p = await app.project('Backyard and garden and everything outside')
  await app.task('Water the plants', { due_date: day(), due_time: '18:30', priority: 1, project_id: p.id })
  await app.task('Call the insurance company about the claim number that is much too long to fit on one line of a phone', { due_date: day(-2) })
  await app.task('Buy diapers')
  await app.send('post', '/routines/routines', { id: id('r'), name: 'Morning reset', emoji: '☀️', color: 'green', position: 1, days_mask: 127, start_time: '06:30', steps: [{ id: id('s'), name: 'Make bed', duration_sec: 120, position: 1 }] })
  const garage = id('g')
  await app.send('post', '/house/places', { id: garage, name: 'Garage' })
  await app.send('post', '/house/items', { id: id('i'), name: 'Cordless drill with both batteries and the charger', place_id: garage })
  await app.send('post', '/house/facts', { id: id('f'), topic: 'filter', label: 'Furnace filter', value: '16x25x1 MERV 8' })
  await app.send('post', '/house/contacts', { id: id('c'), name: 'Pat Plumber', trade: 'Plumber', phone: '(555) 010-1234', email: 'pat.the.plumber.with.a.long.address@plumber.example' })
  await app.send('post', '/house/jobs', { id: id('j'), kind: 'repair', title: 'Dishwasher leak', status: 'done', done_on: day(-3), budget_cents: 30000 })
  await app.send('post', '/house/providers', { id: id('u'), name: 'Made-Up Power Co', service: 'power', budget_category_id: 's-ele', account_number: '000-000-000' })
  await app.send('post', '/house/maintenance', { id: id('m'), name: 'Replace HVAC filter', schedule: { due_date: day(4), due_string: 'every 3 months', recurrence: { freq: 'month', interval: 3 } } })
}
const checkOff = (page: Page, task: string) => page.getByRole('listitem').filter({ hasText: task }).getByRole('button', { name: 'Complete task' }).first().click()
/** The page has something on it and is done loading. */
const settled = (page: Page) => page.waitForFunction(() => /\S/.test(document.querySelector('main')?.innerText.replace(/Loading.*/g, '') ?? ''))
/** What Search shows (pages underneath can have lists to choose from, too). */
const results = (page: Page) => page.getByRole('dialog', { name: 'Search' }).getByRole('option')
/** Open Search the way you would on this device. */
async function openSearch(page: Page, words = '') {
  if (page.viewportSize()!.width < 900) await page.getByRole('navigation', { name: 'Pages' }).getByRole('button', { name: 'Search' }).click()
  else {
    await settled(page)
    await page.keyboard.press('Control+k')
  }
  const box = page.getByRole('combobox', { name: 'Search everything' })
  await expect(box).toBeFocused()
  if (words) await box.fill(words)
  return box
}

situation('A1', 'A mistyped or old address says so and offers a way back', 'both', async ({ page }) => {
  for (const path of ['/nothing-here', '/budget/nope', '/tasks/nope', '/routines/nope', '/house/nope', '/routines/r/gone', '/tasks/projects/gone']) {
    await page.goto(path)
    await expect(page.getByRole('main'), path).toContainText(/isn't here|is not here|not found|gone|deleted/i)
    await expect(page.getByRole('main').getByRole('link').first(), path).toBeVisible()
  }
})

situation('A2', 'On a small phone nothing makes the page slide sideways', 'phone', async ({ page, app }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await lived(app)
  const wide: string[] = []
  for (const path of PAGES) {
    await page.goto(path)
    await settled(page)
    const over = await page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth)
    if (over > 0) wide.push(`${path} by ${over}px`)
  }
  await page.goto('/house')
  await openSearch(page, 'call')
  await expect(results(page).filter({ hasText: 'Call the insurance' })).toBeVisible()
  expect(await page.locator('.search-list').evaluate((el) => el.scrollWidth - el.clientWidth), 'Search').toBe(0)
  expect(wide).toEqual([])
})

/** Words on the page that are too faint against what is behind them (WCAG asks for 4.5; 3 is the floor for big or secondary text). */
const faint = (page: Page) =>
  page.evaluate(() => {
    const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
    const rgba = (c: string) => {
      ctx.clearRect(0, 0, 1, 1)
      ctx.fillStyle = c
      ctx.fillRect(0, 0, 1, 1)
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data
      return [r, g, b, a / 255]
    }
    const lum = ([r, g, b]: number[]) => [r, g, b].map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0)
    const over = (top: number[], under: number[]) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3]))
    const out: string[] = []
    for (const el of document.querySelectorAll<HTMLElement>('body *')) {
      const text = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent!.trim()).join(' ').trim()
      if (!text || !/[a-z0-9]/i.test(text) || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || el.closest('option, :disabled, [aria-hidden=true], select')) continue
      const layers: number[][] = []
      let see = 1
      for (let p: HTMLElement | null = el; p; p = p.parentElement) {
        const s = getComputedStyle(p)
        see *= Number(s.opacity)
        if (s.backgroundImage !== 'none') { layers.length = 0; layers.push([-1]); break }
        const c = rgba(s.backgroundColor)
        if (c[3] > 0) layers.push(c)
        if (c[3] === 1) break
      }
      if (layers.some((l) => l[0] === -1)) continue
      const bg = layers.reduceRight((under, l) => over(l, under), matchMedia('(prefers-color-scheme: dark)').matches ? [0, 0, 0] : [255, 255, 255])
      const ink = rgba(getComputedStyle(el).color)
      const fg = over([ink[0], ink[1], ink[2], ink[3] * see], bg)
      const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x)
      const ratio = (a + 0.05) / (b + 0.05)
      if (ratio < 3) out.push(`${ratio.toFixed(1)} "${text.slice(0, 40)}" (${el.className || el.tagName})`)
    }
    return [...new Set(out)]
  })

/** Every page, looking for text too faint against what's behind it. */
async function readable(page: Page, app: App, colorScheme: 'light' | 'dark') {
  await page.emulateMedia({ colorScheme })
  await lived(app)
  const bad: string[] = []
  for (const path of PAGES) {
    await page.goto(path)
    await settled(page)
    for (const f of await faint(page)) bad.push(`${path}: ${f}`)
  }
  await page.goto('/budget')
  await openSearch(page, 'a')
  await expect(results(page).nth(5)).toBeVisible()
  for (const f of await faint(page)) bad.push(`Search: ${f}`)
  expect([...new Set(bad)]).toEqual([])
}
situation('A3', 'Everything is readable in daylight colors', 'both', ({ page, app }) => readable(page, app, 'light'))
situation('A4', 'Everything is readable at night in dark mode', 'both', ({ page, app }) => readable(page, app, 'dark'))

situation('A5', 'The back button closes an open task instead of leaving the page', 'both', async ({ page, app }) => {
  await app.task('Call the vet', { due_date: day() })
  await page.goto('/budget')
  await page.goto('/tasks/today')
  await page.getByText('Call the vet').click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page).toHaveURL(/\/tasks\/today$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible()
})

situation('A6', 'Signed out overnight: the app says to sign in again instead of showing nothing', 'both', async ({ page, app }) => {
  await lived(app)
  await page.goto('/tasks/today')
  await expect(page.getByText('Water the plants')).toBeVisible()
  // What Cloudflare Access does with an expired sign-in: send every request to its sign-in page.
  await page.route('**/api/**', (r) => r.fulfill({ status: 302, headers: { location: 'https://sign-in.example/login' } }))
  await comeBack(page)
  await expect(page.getByText(/sign(ed)? (in|out)/i).first()).toBeVisible()
})

situation('A7', 'Bad signal in the store: the change is kept and goes through once the signal is back', 'both', async ({ page, app }) => {
  await app.task('Buy diapers', { due_date: day() })
  await page.goto('/tasks/today')
  await expect(page.getByText('Buy diapers')).toBeVisible()
  await page.route('**/api/**', (r) => r.abort())
  await checkOff(page, 'Buy diapers')
  await expect(page.getByRole('alert')).toContainText(/can't reach|couldn't save|offline|not saved/i)
  await page.unroute('**/api/**')
  const again = page.getByRole('button', { name: 'Try again' })
  if (await again.count()) await again.first().click()
  await expect.poll(async () => (await app.tasks()).completions.length, { timeout: 12_000 }).toBe(1)
})

situation('A8', 'Find anything from anywhere with Ctrl+K', 'computer', async ({ page, app }) => {
  await lived(app)
  await page.goto('/budget')
  await settled(page)
  for (const [words, url] of [['cordless', /\/house\/things\?item=/], ['water the plants', /\/tasks\//], ['morning reset', /\/routines\/r\//], ['banks', /\/budget\/banks/]] as const) {
    await page.keyboard.press('Control+k')
    await page.getByRole('combobox', { name: 'Search everything' }).fill(words)
    await expect(results(page).first()).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(url)
  }
})

situation('A15', 'On the phone, find what the plumber charged last month, and open it', 'phone', async ({ page, app }) => {
  await app.budget(book({ txns: [txn(`${month(-1)}-12`, 325.5, 'Pat the plumber', 'b-gen'), txn(day(), 40, 'Shell', 's-fuel')] }))
  await page.goto('/tasks/today')
  await openSearch(page, 'plumber')
  await expect(results(page).first()).toContainText('$325.50')
  await results(page).first().tap()
  const box = page.getByRole('dialog', { name: /transaction/ })
  await expect(box.getByPlaceholder('$0.00')).toHaveValue('325.50')
  await expect(page.getByRole('heading', { level: 1, name: monthName(month(-1)) })).toBeVisible()
  // Closing it leaves you on that month, and a reload doesn't open it again.
  await box.getByRole('button', { name: 'Cancel' }).click()
  await page.reload()
  await expect(page.getByRole('main')).toContainText('Pat the plumber')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

situation('A16', 'Type a thought in Search; nothing fits, so make it a task', 'both', async ({ page, app }) => {
  await app.budget(book())
  await page.goto('/budget')
  await openSearch(page, 'buy a birthday present tomorrow')
  await expect(page.getByText('Nothing found for')).toBeVisible()
  await expect(results(page)).toHaveText([/Add task “buy a birthday present tomorrow”/])
  await page.keyboard.press('Enter')
  const add = page.getByRole('dialog', { name: 'Quick add' })
  await add.getByRole('button', { name: 'Add task', exact: true }).click()
  await expect.poll(async () => (await app.tasks()).tasks.map((t) => [t.content, t.due_date])).toEqual([['buy a birthday present', day(1)]])
  await expect(page).toHaveURL(/\/budget/)
})

situation('A17', 'On Android, Back closes the window on top, not the page', 'phone', async ({ page, app }) => {
  // The browser's own close signal, which tests can't press: what the Back button does, step by step.
  await page.addInitScript(() => {
    const all: EventTarget[] = []
    Object.assign(window, {
      CloseWatcher: class extends EventTarget {
        constructor() {
          super()
          all.push(this)
        }
        destroy() {
          if (all.includes(this)) all.splice(all.indexOf(this), 1)
        }
      },
      pressBack: () => (all.length ? void all[all.length - 1].dispatchEvent(new Event('cancel', { cancelable: true })) : void setTimeout(() => history.back())),
    })
  })
  const back = () => page.evaluate(() => (window as unknown as { pressBack(): void }).pressBack())
  await app.budget(book())
  await page.goto('/tasks/today')
  await page.goto('/budget')
  await page.getByRole('button', { name: 'Add transaction' }).last().click()
  const add = page.getByRole('dialog', { name: 'Add transaction' })
  await add.getByPlaceholder('$0.00').fill('12')
  await back()
  // Something was typed, so it asks; Back again keeps it.
  const ask = page.getByRole('alertdialog').or(page.getByRole('dialog', { name: 'Close without saving?' }))
  await expect(ask).toBeVisible()
  await back()
  await expect(ask).toHaveCount(0)
  await expect(add.getByPlaceholder('$0.00')).toHaveValue('12')
  await back()
  await ask.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(add).toHaveCount(0)
  await openSearch(page)
  await back()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page).toHaveURL(/\/budget/)
  await back()
  await expect(page).toHaveURL(/\/tasks\/today/)
})

situation('A18', '"How do I split a purchase?" typed in Search opens the answer in Help', 'both', async ({ page }) => {
  await page.goto('/routines')
  await openSearch(page, 'How do I split a purchase?')
  await results(page).filter({ hasText: 'Split one purchase' }).click()
  await expect(page).toHaveURL(/\/help\/budget#split$/)
  await expect(page.getByText('+ Another category')).toBeVisible()
})

situation('A19', 'Search again for what I just had open: it is at the top', 'computer', async ({ page, app }) => {
  await lived(app)
  await page.goto('/budget')
  await openSearch(page, 'drill cordless')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog', { name: /Cordless drill/ })).toBeVisible()
  await page.goto('/tasks')
  const box = await openSearch(page)
  const recent = page.getByRole('group', { name: 'Recent' }).getByRole('option')
  await expect(recent).toHaveText([/Cordless drill/])
  // The arrows go down the list and around; Escape closes it and nothing happened.
  await expect(recent).toHaveAttribute('aria-selected', 'true')
  await box.press('ArrowDown')
  await expect(results(page).filter({ hasText: 'Add transaction' })).toHaveAttribute('aria-selected', 'true')
  await box.press('ArrowUp')
  await box.press('ArrowUp')
  await expect(results(page).last()).toHaveAttribute('aria-selected', 'true')
  await box.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page).toHaveURL(/\/tasks/)
})

situation('A20', 'Ctrl+K in the middle of adding a purchase asks before throwing it away', 'computer', async ({ page, app }) => {
  await app.budget(book())
  await page.goto('/budget')
  await page.getByRole('button', { name: /Add transaction/ }).first().click()
  const box = page.getByRole('dialog', { name: 'Add transaction' })
  await box.getByPlaceholder('$0.00').fill('12')
  await page.keyboard.press('Control+k')
  await page.getByRole('button', { name: 'Keep editing' }).click()
  await expect(page.getByRole('dialog', { name: 'Search' })).toHaveCount(0)
  await expect(box.getByPlaceholder('$0.00')).toHaveValue('12')
  await page.keyboard.press('Control+k')
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(box).toHaveCount(0)
  // With nothing typed there's nothing to lose, so Search just opens.
  await page.getByRole('button', { name: /Add transaction/ }).first().click()
  await expect(box).toBeVisible()
  await page.keyboard.press('Control+k')
  await expect(page.getByRole('combobox', { name: 'Search everything' })).toBeFocused()
  await expect(box).toHaveCount(0)
})

situation('A9', 'One of us in Budget and the other in Tasks at the same moment', 'both', async ({ page, ann, app }) => {
  await app.people()
  await app.budget(book())
  await app.task('Feed the cat', { due_date: day() })
  await Promise.all([page.goto('/budget'), ann.goto('/tasks/today')])
  await page.getByRole('button', { name: /Add transaction/ }).click()
  const box = page.getByRole('dialog', { name: 'Add transaction' })
  await box.getByPlaceholder('$0.00').fill('12.34')
  await box.locator('select').first().selectOption({ label: 'Groceries' })
  await Promise.all([
    box.getByRole('button', { name: 'Add', exact: true }).click(),
    checkOff(ann, 'Feed the cat'),
  ])
  await expect.poll(async () => (await app.tasks()).completions.map((c) => c.completed_by)).toEqual([ANN])
  await expect.poll(async () => JSON.stringify(await app.send('get', '/budget/export'))).toContain('12.34')
})

situation('A10', 'Help explains every section, and searching it finds the answer', 'both', async ({ page }) => {
  await page.goto('/budget')
  const link = page.getByRole('link', { name: 'Help' }).first()
  await link.click()
  await expect(page.getByRole('heading', { level: 1, name: 'Help' })).toBeVisible()
  for (const s of ['Budget', 'Tasks', 'Routines', 'House']) await expect(page.getByRole('main')).toContainText(s)
  await page.getByRole('searchbox').fill('split')
  await expect(page.getByRole('main')).toContainText(/split/i)
})

situation('A11', 'On a phone the tab you are on is always in view', 'phone', async ({ page, app }) => {
  await lived(app)
  for (const [path, tab] of [['/budget/history', 'History'], ['/budget/setup', 'Setup'], ['/house/utilities', 'Utilities'], ['/house', 'Ask'], ['/routines/stats', 'Stats'], ['/tasks/upcoming', 'Upcoming']]) {
    await page.goto(path)
    const link = page.getByRole('main').getByRole('navigation').getByRole('link', { name: tab, exact: true })
    await expect(link, path).toBeInViewport({ ratio: 0.99 })
    await expect(link, path).toHaveAttribute('aria-current', 'page')
  }
})

situation('A12', 'Reload while looking at an earlier month and stay on that month', 'both', async ({ page, app }) => {
  await app.budget(book({ txns: [txn(day(), 20, 'Milk', 's-gro'), txn(`${month(-1)}-10`, 55, 'Earlier groceries', 's-gro')] }))
  await page.goto('/budget')
  await page.getByLabel('Previous month').or(page.getByRole('button', { name: /‹|◀|←/ })).first().click()
  await expect(page.getByRole('main')).toContainText('Earlier groceries')
  await page.reload()
  await expect(page.getByRole('main')).toContainText(monthName(month(-1)))
  await expect(page.getByRole('main')).toContainText('Earlier groceries')
})

situation('A13', 'Browser tabs and bookmarks say which page they are', 'computer', async ({ page, app }) => {
  await lived(app)
  const titles = new Map<string, string>()
  for (const path of PAGES) {
    await page.goto(path)
    await settled(page)
    titles.set(path, await page.title())
  }
  expect(new Set(titles.values()).size, JSON.stringify([...titles.values()])).toBe(PAGES.length)
  expect(titles.get('/budget/banks')).toContain('Banks')
})

situation('A14', 'Will sees himself signed in and Ann sees herself', 'computer', async ({ page, ann }) => {
  await Promise.all([page.goto('/budget'), ann.goto('/budget')])
  await expect(page.locator('.sidebar')).toContainText(WILL)
  await expect(ann.locator('.sidebar')).toContainText(ANN)
})

// ---- the second round ----

const main = (page: Page) => page.getByRole('main')
/** Where to start in each section, and what brings the first thing in. */
const BEGIN: [string, string | RegExp][] = [
  ['/budget/month', 'Getting started'],
  ['/budget/transactions', /No transactions yet/],
  ['/budget/history', /No data yet|Nothing yet/],
  ['/tasks/today', /Press \+|Press Q|Add task/],
  ['/tasks/inbox', /Press \+|Press Q|Add task/],
  ['/tasks/completed', 'Nothing completed yet'],
  ['/routines', 'New routine'],
  ['/routines/stats', /routine/i],
  ['/house', 'Ask where something is'],
  ['/house/things', /Nothing|Add a thing/],
  ['/house/maintenance', 'Start with a few common ones'],
  ['/house/jobs', 'Nothing logged yet'],
]

situation('A21', 'The very first time: nothing is in the app yet, and every page opens and says how to begin', 'both', async ({ page, app }) => {
  expect((await app.tasks()).tasks).toEqual([])
  for (const path of PAGES.filter((p) => p !== '/budget/banks/b-car')) {
    await page.goto(path)
    await settled(page)
    await expect(main(page).getByRole('heading').or(main(page).getByRole('textbox')).first(), path).toBeVisible()
    await expect(main(page), path).not.toContainText(/NaN|undefined|Infinity|Invalid Date/)
  }
  for (const [path, words] of BEGIN) {
    await page.goto(path)
    await expect(main(page), path).toContainText(words)
  }
})

situation('A22', 'The app open in two tabs: what is done in one shows in the other', 'computer', async ({ page, context, app }) => {
  await app.budget(book())
  await app.task('Feed the cat')
  const other = await context.newPage()
  await Promise.all([page.goto('/tasks/inbox'), other.goto('/tasks/inbox')])
  await expect(main(other)).toContainText('Feed the cat')
  await checkOff(page, 'Feed the cat')
  await expect.poll(async () => (await app.tasks()).completions.length).toBe(1)
  await comeBack(other)
  await expect(main(other)).not.toContainText('Feed the cat')
  // And one tab's change doesn't undo the other's.
  await other.goto('/tasks/inbox')
  await expect(main(other)).not.toContainText('Feed the cat')
})

situation('A23', 'The app was updated while it was open: it says so, and Reload brings the new one', 'both', async ({ page, app }) => {
  await app.budget(book())
  await page.goto('/tasks/inbox')
  await settled(page)
  await expect(page.getByRole('button', { name: 'Reload' })).toHaveCount(0)
  // The next time it looks, there's a newer app: one with another script.
  await page.route(
    (url) => url.pathname === '/',
    async (route) => {
      const r = await route.fetch()
      await route.fulfill({ response: r, body: (await r.text()).replace(/src="\/assets\/[^"]+"/, 'src="/assets/index-newer.js"') })
    },
  )
  await comeBack(page)
  await expect(page.getByText(/new version/i)).toBeVisible()
  const reloaded = page.waitForEvent('framenavigated')
  await page.getByRole('button', { name: 'Reload' }).click()
  await reloaded
  await settled(page)
})

situation('A24', 'Slow internet: every section says Loading, never that there is nothing', 'both', async ({ page, app }) => {
  await lived(app)
  await page.route('**/api/**', async (route) => {
    await new Promise((r) => setTimeout(r, 1500))
    await route.continue().catch(() => {})
  })
  for (const path of ['/budget/month', '/tasks/inbox', '/tasks/today', '/routines', '/house/things', '/house/jobs']) {
    await page.goto(path)
    await expect(main(page), path).toContainText('Loading')
    await expect(main(page), path).not.toContainText(/Nothing|No .* yet|first routine|All clear/i)
    await expect(main(page), path).not.toContainText('Loading', { timeout: 15_000 })
  }
})

situation('A25', 'The server stumbles once while saving: the change goes through on the next try', 'both', async ({ page, app }) => {
  await page.goto('/tasks/inbox')
  await settled(page)
  let stumbles = 1
  await page.route('**/api/tasks/items', async (route) => {
    if (route.request().method() === 'POST' && stumbles-- > 0) return route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"D1_ERROR: Network connection lost."}' })
    return route.continue()
  })
  await main(page).getByRole('button', { name: 'Add task' }).first().click()
  await page.getByLabel('Task name').fill('Renew the passport')
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await app.tasks()).tasks.map((t) => t.content), { timeout: 15_000 }).toEqual(['Renew the passport'])
  await expect(main(page)).toContainText('Renew the passport')
})

/** Buttons, links and boxes a screen reader has no name for. */
async function nameless(page: Page) {
  const cdp = await page.context().newCDPSession(page)
  const { nodes } = (await cdp.send('Accessibility.getFullAXTree')) as { nodes: { ignored: boolean; role?: { value: string }; name?: { value: string }; backendDOMNodeId?: number }[] }
  const roles = ['button', 'link', 'textbox', 'searchbox', 'combobox', 'checkbox', 'radio', 'spinbutton', 'slider', 'DateTime', 'Date', 'InputTime', 'dialog', 'alertdialog', 'tab', 'menuitem', 'listbox']
  const out: string[] = []
  for (const n of nodes) {
    if (n.ignored || !roles.includes(n.role?.value ?? '') || n.name?.value?.trim()) continue
    const { node } = (await cdp.send('DOM.describeNode', { backendNodeId: n.backendDOMNodeId })) as { node: { localName: string; attributes?: string[] } }
    out.push(`${n.role!.value} <${node.localName} ${(node.attributes ?? []).join(' ').slice(0, 80)}>`)
  }
  await cdp.detach()
  return [...new Set(out)]
}

situation('A26', 'With a screen reader: every button, link and box says what it is', 'both', async ({ page, app }) => {
  await lived(app)
  const bad: string[] = []
  for (const path of PAGES) {
    await page.goto(path)
    await settled(page)
    for (const n of await nameless(page)) bad.push(`${path}: ${n}`)
  }
  expect(bad).toEqual([])
})

situation('A27', 'A phone on its side, a tablet, and the page at twice its size: nothing is cut off', 'computer', async ({ page, app }) => {
  await lived(app)
  const wide: string[] = []
  for (const [width, height] of [[860, 390], [820, 1180], [640, 450]]) {
    await page.setViewportSize({ width, height })
    for (const path of PAGES) {
      await page.goto(path)
      await settled(page)
      const over = await page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth)
      if (over > 0) wide.push(`${path} at ${width}x${height} by ${over}px`)
    }
  }
  expect(wide).toEqual([])
})

situation('A28', 'Both rename the same task at once: one of them wins, and both see that one', 'both', async ({ page, ann, app }) => {
  await app.task('Call Sam')
  await Promise.all([page.goto('/tasks/inbox'), ann.goto('/tasks/inbox')])
  for (const [p, name] of [[page, 'Call Sam at work'], [ann, 'Call Sam at home']] as const) {
    await p.getByRole('listitem').filter({ hasText: 'Call Sam' }).click()
    await p.getByLabel('Task name').fill(name)
  }
  await Promise.all([page.keyboard.press('Enter'), ann.keyboard.press('Enter')])
  await expect.poll(async () => (await app.tasks()).tasks[0].content).toMatch(/at (work|home)/)
  await page.waitForTimeout(500)
  await Promise.all([comeBack(page), comeBack(ann)])
  const now = (await app.tasks()).tasks[0].content as string
  for (const p of [page, ann]) await expect(p.getByLabel('Task name')).toHaveValue(now)
})

situation('A29', 'Print the packing list: only the list comes out, not the buttons around it', 'computer', async ({ page, app }) => {
  const p = await app.project('Beach trip')
  for (const n of ['Towels', 'Sunscreen']) await app.task(n, { project_id: p.id })
  await page.goto(`/tasks/projects/${p.id}`)
  await expect(main(page)).toContainText('Sunscreen')
  await page.emulateMedia({ media: 'print' })
  await expect(page.getByRole('heading', { name: 'Beach trip' })).toBeVisible()
  await expect(page.getByText('Towels')).toBeVisible()
  await expect(page.locator('.sidebar')).toBeHidden()
  await expect(main(page).getByRole('button', { name: 'Add task' })).toBeHidden()
  await expect(main(page).getByRole('button', { name: 'Select tasks' })).toBeHidden()
})

// ---------- third round ----------

situation('A30', 'Deep in a project or a routine on the phone, the tabs still show where that is', 'phone', async ({ page, app }) => {
  const p = await app.project('Garden')
  const r = id('r')
  await app.send('post', '/routines/routines', { id: r, name: 'Morning', emoji: '☀️', color: 'green', position: 1, days_mask: 127, steps: [{ id: id('s'), name: 'Make bed', duration_sec: 60, position: 1 }] })
  for (const [path, tab] of [[`/tasks/projects/${p.id}`, 'Browse'], ['/tasks/completed', 'Browse'], [`/routines/r/${r}`, 'Routines'], ['/budget/banks/b-car', 'Banks']]) {
    await page.goto(path)
    const on = page.getByRole('navigation', { name: 'Pages' }).locator('a.active')
    await expect(on, path).toHaveText(tab)
    await expect(on, path).toBeInViewport({ ratio: 1 })
  }
})

situation('A31', 'No signal in the store, then closed the app: it is all saved the next time it opens', 'both', async ({ page, context, app }) => {
  await app.budget(book())
  await page.goto('/tasks/inbox')
  await expect(main(page)).toContainText('Add task')
  await context.route('**/api/**', (r) => (r.request().method() === 'GET' ? r.continue() : r.abort()))
  await main(page).getByRole('button', { name: 'Add task' }).first().click()
  await page.getByLabel('Task name').fill('Return the drill')
  await page.keyboard.press('Enter')
  await page.goto('/budget/month')
  await page.getByRole('button', { name: /Add transaction/ }).click()
  await page.getByRole('dialog', { name: 'Add transaction' }).getByPlaceholder('$0.00').fill('12.34')
  await page.getByRole('dialog', { name: 'Add transaction' }).getByPlaceholder(/What was it/).fill('Market')
  await page.getByRole('dialog', { name: 'Add transaction' }).getByRole('button', { name: 'Add', exact: true }).click()
  await expect(main(page)).toContainText('Market')
  await page.close()
  await context.unroute('**/api/**')
  const later = await context.newPage()
  await later.goto('/budget/month')
  await expect(main(later)).toContainText('Market')
  await expect.poll(async () => (await app.tasks()).tasks.map((t) => t.content)).toEqual(['Return the drill'])
  expect(app.sql("SELECT amount_cents FROM budget_txns WHERE description = 'Market' AND deleted_at IS NULL")).toMatchObject([{ amount_cents: 1234 }])
})

situation('A32', 'Ten years from now: 15,000 purchases, 8,000 finished tasks and 5,000 routines played, and every page still opens fast', 'computer', async ({ page, app }) => {
  await app.budget({ ...book(), settings: { startMonth: month(-120), members: ['Will', 'Ann'] } })
  const p = await app.project('Home')
  const r = id('r')
  await app.send('post', '/routines/routines', { id: r, name: 'Morning', emoji: '☀️', color: 'green', position: 1, days_mask: 127, start_time: '06:30', steps: [{ id: id('s'), name: 'Make bed', duration_sec: 60, position: 1 }] })
  const many = (n: number) => `WITH RECURSIVE n(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM n WHERE i < ${n - 1})`
  app.sql(`${many(15000)} INSERT INTO budget_txns (id, date, month, amount_cents, description, kind, category_id, source, created_by, updated_by)
    SELECT 'old-' || i, date('now', '-' || (i % 3600 + 1) || ' days'), substr(date('now', '-' || (i % 3600 + 1) || ' days'), 1, 7), 100 + i % 9000, 'Shop ' || (i % 400), 'expense', CASE i % 3 WHEN 0 THEN 's-gro' WHEN 1 THEN 's-fuel' ELSE 'b-gen' END, 'import', 'x', 'x' FROM n`)
  app.sql(`${many(8000)} INSERT INTO task_completions (id, task_id, content, project_id, completed_at, completed_by, closed_ids)
    SELECT 'done-' || i, 'gone-' || i, 'Chore ' || i, '${p.id}', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-' || (i * 10) || ' hours'), '${WILL}', '[]' FROM n`)
  app.sql(`${many(5000)} INSERT INTO routine_runs (id, routine_id, routine_name, routine_emoji, run_by, local_date, started_at, finished_at, status, planned_sec, actual_sec, steps_total, steps_done, steps_skipped)
    SELECT 'run-' || i, '${r}', 'Morning', '☀️', '${WILL}', date('now', '-' || i || ' days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-' || i || ' days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-' || i || ' days'), 'done', 60, 70, 1, 1, 0 FROM n`)
  const slow: string[] = []
  for (const path of PAGES) {
    const from = Date.now()
    await page.goto(path)
    await settled(page)
    const took = Date.now() - from
    if (took > 2500) slow.push(`${path}: ${took} ms`)
  }
  expect(slow).toEqual([])
  await page.goto('/budget/transactions')
  await page.getByLabel('Search transactions').fill('Shop 123')
  await expect(page.locator('.found')).toContainText(/^3\d transactions/)
})

situation('A33', 'A double tap on Add or Save never adds it twice, and never presses what is underneath', 'phone', async ({ page, app }) => {
  await app.budget(book())
  await page.goto('/budget/month')
  await page.getByRole('button', { name: /Add transaction/ }).click()
  const add = page.getByRole('dialog', { name: 'Add transaction' })
  await add.getByPlaceholder('$0.00').fill('9.99')
  await add.getByPlaceholder(/What was it/).fill('Twice')
  await add.getByRole('button', { name: 'Add', exact: true }).dblclick()
  await expect.poll(() => app.sql("SELECT count(*) AS n FROM budget_txns WHERE description = 'Twice'")[0].n).toBe(1)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.goto('/house/things')
  await page.getByRole('button', { name: '+ Room' }).click()
  await page.getByRole('dialog').getByLabel('Name').fill('Attic')
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).dblclick()
  await page.getByPlaceholder(/Add a thing/).fill('Fan')
  await page.getByRole('main').getByRole('button', { name: 'Add', exact: true }).dblclick()
  await page.waitForTimeout(500)
  const h = (await app.send('get', '/house')) as { places: unknown[]; items: unknown[] }
  expect([h.places.length, h.items.length]).toEqual([1, 1])
  await page.goto('/routines/new')
  await page.getByLabel('Routine name').fill('Evening')
  await page.getByRole('button', { name: 'Create' }).dblclick()
  await page.waitForTimeout(500)
  expect(((await app.send('get', '/routines')) as { routines: unknown[] }).routines.length).toBe(1)
})

situation('A34', 'Deleted a task, went to Budget, and only then saw it was the wrong one: Undo is still there', 'both', async ({ page, app }) => {
  await app.budget(book())
  await app.task('Renew the passport')
  await page.goto('/tasks/inbox')
  await page.getByRole('listitem').filter({ hasText: 'Renew the passport' }).locator('.task-main').click()
  await page.getByRole('dialog', { name: 'Task', exact: true }).getByRole('button', { name: 'More actions' }).click()
  await page.getByRole('button', { name: 'Delete task' }).click()
  await page.getByRole('link', { name: 'Budget' }).last().click()
  await expect(page.getByRole('heading', { name: 'Everyday spending' })).toBeVisible()
  await page.getByRole('status').getByRole('button', { name: 'Undo' }).click()
  await expect.poll(async () => (await app.tasks()).tasks.map((t) => t.content)).toEqual(['Renew the passport'])
})

situation('A35', 'Escape closes the menu first, then the window, and never the page', 'computer', async ({ page, app }) => {
  await app.task('Renew the passport', { due_date: day() })
  await page.goto('/tasks/today')
  await page.getByRole('listitem').filter({ hasText: 'Renew the passport' }).locator('.task-main').click()
  const box = page.getByRole('dialog', { name: 'Task', exact: true })
  await box.getByRole('button', { name: 'More actions' }).click()
  await expect(page.getByRole('button', { name: 'Delete task' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Delete task' })).toHaveCount(0)
  await expect(box).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(box).toHaveCount(0)
  await expect(page).toHaveURL(/\/tasks\/today$/)
})

situation('A36', 'From Help straight back to where I was', 'both', async ({ page, app }) => {
  await app.budget(book())
  await page.goto('/budget/banks')
  await expect(page.getByRole('heading', { name: 'Banks & goals' })).toBeVisible()
  await page.getByRole('link', { name: 'Help' }).first().click()
  await expect(page.getByRole('main')).toContainText('Banks')
  await page.goBack()
  await expect(page.getByRole('heading', { name: 'Banks & goals' })).toBeVisible()
})
