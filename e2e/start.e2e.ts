import { test, expect, month, monthName, type App, type Page } from './app'
import { book } from './situations/book'

// "Start 2027": where the money is when the budget starts, asked once. The budget here starts next month.
const start = (page: Page) => page.getByRole('dialog', { name: /^Start / })
const saved = async (app: App) =>
  (await app.send('get', '/budget/export')) as unknown as {
    txns: { amount: number; date: string; kind: string }[]
    closes: { month: string; balances: Record<string, number>; cardsOwed: number }[]
    categories: { id: string; openingBalance?: number }[]
  }

test.beforeEach(async ({ app }) => {
  await app.budget({ ...book(), settings: { startMonth: month(1), members: ['Will', 'Ann'] }, txns: [] })
})

test('Start asks for accounts, pay and banks, saves each step, and can be changed later', async ({ page, app }) => {
  await page.goto('/budget/month')
  const begin = page.locator('section.card').filter({ has: page.getByRole('heading', { name: 'Getting started' }) })
  await begin.getByRole('button', { name: /^Start / }).click()
  const box = start(page)
  await box.getByLabel('Checking').fill('6,000')
  await box.getByLabel('Savings account').fill('3000')
  await box.getByLabel('Stocks').fill('1000')
  await box.getByLabel('Owed on credit cards').fill('500')
  await box.getByRole('button', { name: 'Next' }).click()

  await box.getByLabel('Paycheck').fill('5000')
  await box.getByRole('button', { name: 'Next' }).click()

  // 10,000 less 500 on cards and 5,000 of pay.
  const left = box.locator('.start-left')
  await expect(left).toContainText('$4,500.00')
  await box.getByLabel('Vacation').fill('5000')
  await expect(left).toContainText('Too much given out')
  await box.getByLabel('Vacation').fill('1500.50')
  await box.getByRole('button', { name: 'Put it in General' }).click()
  await expect(box.getByLabel('General')).toHaveValue('2999.50')
  await expect(left).toContainText('$0.00')

  // Back and on again adds nothing twice.
  await box.getByRole('button', { name: 'Back' }).click()
  await expect(box.getByLabel('Paycheck')).toHaveValue('5000')
  await box.getByRole('button', { name: 'Next' }).click()
  await expect(left).toContainText('$0.00')
  // The banks marked cash come to 4,500, and there's 3,500 of cash for them.
  await expect(box).toContainText('$1,000.00 more than your cash')
  await box.getByRole('button', { name: 'Done' }).click()
  await expect(box).toHaveCount(0)
  await expect(begin.locator('li.done')).toHaveCount(3)

  await expect.poll(async () => (await saved(app)).categories.find((c) => c.id === 'b-gen')?.openingBalance).toBe(2999.5)
  const now = await saved(app)
  expect(now.categories.find((c) => c.id === 'b-vac')?.openingBalance).toBe(1500.5)
  expect(now.closes).toHaveLength(1)
  expect(now.closes[0]).toMatchObject({ month: month(0), cardsOwed: 500, balances: { 'a-chk': 6000, 'a-sav': 3000, 'a-inv': 1000 } })
  expect(now.txns.map((t) => [t.kind, t.amount, t.date.slice(0, 7)])).toEqual([['income', 5000, month(0)]])

  // Month still opens on the first month of the budget.
  await page.goto('/budget/month')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(monthName(month(1)))

  // Later, from Setup: what was saved is there, and a correction changes it.
  await page.goto('/budget/setup')
  await page.getByRole('button', { name: /where you stand/ }).click()
  await expect(box.getByLabel('Checking')).toHaveValue('6000')
  await box.getByLabel('Checking').fill('6100')
  await box.getByRole('button', { name: 'Next' }).click()
  await box.getByLabel('Paycheck').fill('5100')
  await box.getByRole('button', { name: 'Next' }).click()
  await expect(left).toContainText('$0.00')
  await box.getByRole('button', { name: 'Done' }).click()
  await expect.poll(async () => (await saved(app)).txns.map((t) => t.amount)).toEqual([5100])
  expect((await saved(app)).closes[0].balances['a-chk']).toBe(6100)
})

test('Nothing in Start is wider than the screen', async ({ page }) => {
  await page.goto('/budget/setup')
  await page.getByRole('button', { name: /where you stand/ }).click()
  for (const next of ['Next', 'Next', 'Done']) {
    await expect(start(page).getByRole('button', { name: next })).toBeVisible()
    expect(await start(page).evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0)
    if (next !== 'Done') await start(page).getByRole('button', { name: next }).click()
  }
})
