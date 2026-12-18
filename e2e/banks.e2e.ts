import { test, expect } from '@playwright/test'
import { loadBudget } from './helpers'

// Fixture balances: Home repairs -400 (full at 5,000), Travel 500 (full at 2,000), Fun money 250,
// Leftovers -100 (gets leftovers). One goal, New car: 3,000 saved of 12,000.

test.beforeEach(async ({ request }) => {
  await loadBudget(request)
})

test('Banks page loads with separate banks and goals totals', async ({ page }) => {
  await page.goto('/budget/banks')
  await expect(page.getByRole('heading', { name: 'Banks & goals' })).toBeVisible()

  const summary = page.locator('.banks-summary')
  await expect(summary.locator('.stat').filter({ hasText: 'Savings banks' })).toContainText('$250.00')
  await expect(summary.locator('.stat').filter({ hasText: 'Savings banks' })).toContainText('2 of 4 below zero')
  await expect(summary.locator('.stat').filter({ hasText: 'Savings goals' })).toContainText('$3,000.00')
  await expect(summary.locator('.stat').filter({ hasText: 'Banks and goals together' })).toContainText('$3,250.00')

  // The banks card total is the banks alone, not banks + goals.
  const banksCard = page.locator('section.card').filter({ has: page.getByRole('heading', { name: 'Savings banks' }) })
  await expect(banksCard.locator('.card-total')).toHaveText('$250.00')
})

test('Each bank shows its amount next to its name, in setup order', async ({ page }) => {
  await page.goto('/budget/banks')
  const rows = page.getByRole('list', { name: 'Savings bank balances' }).getByRole('listitem')
  await expect(rows).toHaveCount(4)
  const expected = [
    ['Home repairs', '−$400.00', 'full at $5,000'],
    ['Travel', '$500.00', '25% full'],
    ['Fun money', '$250.00', 'Can invest'],
    ['Leftovers', '−$100.00', 'gets leftovers'],
  ]
  for (const [i, [name, amount, meta]] of expected.entries()) {
    const row = rows.nth(i)
    await expect(row.locator('.bar-name')).toHaveText(name)
    await expect(row.locator('.bar-amount')).toHaveText(amount)
    await expect(row.locator('.bar-meta')).toContainText(meta)
  }
})

test('Every bank has a same-size bar that fills to how full the bank is', async ({ page }) => {
  await page.goto('/budget/banks')
  const rows = page.getByRole('list', { name: 'Savings bank balances' }).getByRole('listitem')
  await expect(rows).toHaveCount(4)

  // Home repairs is below zero: an empty bar.
  await expect(rows.nth(0).locator('.bar-track.below')).toBeVisible()
  await expect(rows.nth(0).locator('.bar-fill')).toHaveCount(0)

  // Travel has 500 of 2,000: a quarter full.
  const track = await rows.nth(1).locator('.bar-track').boundingBox()
  const fill = await rows.nth(1).locator('.bar-fill').boundingBox()
  expect(track && fill).toBeTruthy()
  expect(fill!.width / track!.width).toBeCloseTo(0.25, 2)

  // Fun money has no full size and is above zero: an all-green bar.
  await expect(rows.nth(2).locator('.bar-meta')).toContainText('no full size')
  const funTrack = await rows.nth(2).locator('.bar-track').boundingBox()
  const funFill = await rows.nth(2).locator('.bar-fill').boundingBox()
  expect(funFill!.width).toBeCloseTo(funTrack!.width, 0)

  // Leftovers has no full size and is below zero: an empty bar.
  await expect(rows.nth(3).locator('.bar-track.below')).toBeVisible()
  await expect(rows.nth(3).locator('.bar-fill')).toHaveCount(0)

  // Every bank and goal has a bar, all the same width.
  const widths = await page.locator('.bar-track').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().width)))
  expect(widths.length).toBe(5) // 4 banks + the New car goal
  expect(new Set(widths).size).toBe(1)

  // No red bars: every bar is the same gray behind the green.
  const colors = await page.locator('.bar-track').evaluateAll((els) => els.map((e) => getComputedStyle(e).backgroundColor))
  expect(new Set(colors).size).toBe(1)
})

test('Pointing at or tapping a bank shows its details', async ({ page, isMobile }) => {
  await page.goto('/budget/banks')
  const row = page.getByRole('list', { name: 'Savings bank balances' }).getByRole('listitem').first()
  if (isMobile) await row.tap()
  else await row.hover()
  const tip = page.getByRole('tooltip')
  await expect(tip).toBeVisible()
  await expect(tip).toContainText('Home repairs')
  const detail = (label: string) => tip.locator('dl > div').filter({ has: page.getByText(label, { exact: true }) }).locator('dd')
  await expect(detail('Full at')).toHaveText('$5,000.00')
  await expect(detail('To fill')).toHaveText('$5,400.00')
})

test('Goals show progress toward their target', async ({ page }) => {
  await page.goto('/budget/banks')
  const goal = page.getByRole('list', { name: 'Savings goal progress' }).getByRole('listitem')
  await expect(goal).toHaveCount(1)
  await expect(goal.locator('.bar-name')).toHaveText('New car')
  await expect(goal.locator('.bar-amount')).toHaveText('$3,000.00')
  await expect(goal.locator('.bar-meta')).toContainText('of $12,000 by Dec 2030')
})

test('The month-end close link opens Month end', async ({ page }) => {
  await page.goto('/budget/banks')
  await page.getByRole('link', { name: 'month-end close' }).click()
  await expect(page).toHaveURL(/\/budget\/close$/)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
})

test('Nothing on the Banks page is wider than the screen', async ({ page }) => {
  await page.goto('/budget/banks')
  await expect(page.getByRole('list', { name: 'Savings bank balances' })).toBeVisible()
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow).toBeLessThanOrEqual(0)
})
