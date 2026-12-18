import { test, expect, type Locator, type Page } from '@playwright/test'
import { loadBudget } from './helpers'

// Fixture (e2e/fixtures/month-view.json): a $3,000 paycheck in February funds March, the latest month with
// anything in it, so the Month page opens on March 2025. March has 8 transactions: Rent, 3 Groceries
// (two at "Corner Market"), 1 Fuel, 1 Travel (a bank), 1 New car (a goal) and the March paycheck.
// The Phone bill has no transaction, so it counts as paid at its usual $60.

test.beforeEach(async ({ request }) => {
  await loadBudget(request, 'month-view')
})

const card = (page: Page, name: string | RegExp) =>
  page.locator('section.card').filter({ has: page.getByRole('heading', { name, exact: typeof name === 'string' }) })
const everyday = (page: Page) => card(page, 'Everyday spending')
const fixed = (page: Page) => card(page, 'Fixed bills')
const banks = (page: Page) => card(page, 'Savings banks this month')
const transactions = (page: Page) => card(page, /^Transactions/)
const txnRows = (page: Page) => transactions(page).locator('.txn-list li')
const row = (where: Locator, name: string) => where.getByRole('row').filter({ hasText: name })
/** Tap on a phone, click on a computer. */
const press = (target: Locator, isMobile: boolean) => (isMobile ? target.tap() : target.click())

async function open(page: Page) {
  await page.goto('/budget/month')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('March 2025')
  await expect(txnRows(page)).toHaveCount(8)
}

test('Everyday spending and Fixed bills sit on top, with Savings banks full width below', async ({ page, isMobile }) => {
  await open(page)
  const e = (await everyday(page).boundingBox())!
  const f = (await fixed(page).boundingBox())!
  const b = (await banks(page).boundingBox())!
  const t = (await transactions(page).boundingBox())!

  if (isMobile) {
    // Phones stack them in the same order, with space between the cards.
    expect(f.y).toBeGreaterThanOrEqual(e.y + e.height + 8)
    expect(b.y).toBeGreaterThanOrEqual(f.y + f.height + 8)
    expect(t.y).toBeGreaterThanOrEqual(b.y + b.height + 8)
    expect(b.width).toBeCloseTo(e.width, 0)
  } else {
    // Side by side: Everyday spending on the left, Fixed bills on the right, tops lined up.
    expect(Math.abs(e.y - f.y)).toBeLessThan(2)
    expect(f.x).toBeGreaterThan(e.x + e.width)
    // Savings banks spans both columns, below both of them.
    expect(b.y).toBeGreaterThan(Math.max(e.y + e.height, f.y + f.height))
    expect(b.x).toBeCloseTo(e.x, 0)
    expect(b.x + b.width).toBeCloseTo(f.x + f.width, 0)
    // Transactions stay at the bottom.
    expect(t.y).toBeGreaterThan(b.y + b.height)
  }

  // Goals are listed with the banks.
  await expect(row(banks(page), 'New car')).toContainText('goal')
})

test('Clicking a category shows only its transactions, and Show all or clicking it again brings them back', async ({ page, isMobile }) => {
  await open(page)
  await expect(transactions(page)).toContainText('Click or tap any category above to see only its transactions.')

  const groceries = row(everyday(page), 'Groceries')
  await press(groceries, isMobile)
  await expect(txnRows(page)).toHaveCount(3)
  for (const select of await txnRows(page).locator('select').all()) await expect(select).toHaveValue('semi-groceries')
  await expect(transactions(page).getByRole('heading')).toHaveText('Transactions (3)')
  await expect(transactions(page).locator('.txn-filter')).toContainText('Showing only Groceries')
  await expect(groceries).toHaveAttribute('aria-current', 'true')
  await expect(groceries).toHaveClass(/picked/)
  // The page moves down to the list so you can see it.
  await expect(transactions(page).locator('.txn-filter')).toBeInViewport()

  // Clicking the same category again shows everything.
  await press(groceries, isMobile)
  await expect(txnRows(page)).toHaveCount(8)
  await expect(groceries).not.toHaveAttribute('aria-current', 'true')
  await expect(transactions(page).locator('.txn-filter')).toHaveCount(0)

  // So does Show all.
  await press(groceries, isMobile)
  await expect(txnRows(page)).toHaveCount(3)
  await press(transactions(page).getByRole('button', { name: 'Show all' }), isMobile)
  await expect(txnRows(page)).toHaveCount(8)
  await expect(groceries).not.toHaveClass(/picked/)
})

test('Fixed bills, savings banks and goals can be picked too', async ({ page, isMobile }) => {
  await open(page)

  await press(row(fixed(page), 'Rent'), isMobile)
  await expect(txnRows(page)).toHaveCount(1)
  await expect(txnRows(page).first()).toContainText('Rent for March')

  // Picking another category switches straight to it; only one row is picked at a time.
  await press(row(banks(page), 'Travel'), isMobile)
  await expect(txnRows(page)).toHaveCount(1)
  await expect(txnRows(page).first()).toContainText('Train tickets')
  await expect(page.locator('tr.picked')).toHaveCount(1)
  await expect(transactions(page).locator('.txn-filter')).toContainText('Showing only Travel')

  await press(row(banks(page), 'New car'), isMobile)
  await expect(txnRows(page)).toHaveCount(1)
  await expect(txnRows(page).first()).toContainText('Car dealer deposit')

  // A fixed bill with no transactions says why it still shows an amount.
  await press(row(fixed(page), 'Phone'), isMobile)
  await expect(txnRows(page)).toHaveCount(0)
  await expect(transactions(page)).toContainText('No Phone transactions in March. A fixed bill with none counts as paid at its usual $60.00.')
})

test('Search works inside the picked category, and the pick stays when changing months', async ({ page, isMobile }) => {
  await open(page)
  await press(row(everyday(page), 'Groceries'), isMobile)
  await expect(txnRows(page)).toHaveCount(3)

  await transactions(page).getByPlaceholder('Search').fill('corner')
  await expect(txnRows(page)).toHaveCount(2)
  await transactions(page).getByPlaceholder('Search').fill('')
  await expect(txnRows(page)).toHaveCount(3)

  // February has only the paycheck, so there are no Groceries transactions there.
  await press(page.getByRole('button', { name: 'Previous month' }), isMobile)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('February 2025')
  await expect(transactions(page).locator('.txn-filter')).toContainText('Showing only Groceries')
  await expect(transactions(page)).toContainText('No Groceries transactions in February.')
  await press(page.getByRole('button', { name: 'Next month' }), isMobile)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('March 2025')
  await expect(txnRows(page)).toHaveCount(3)
})

test('A category row can be picked from the keyboard', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Keyboard only on a computer')
  await open(page)
  const fuel = row(everyday(page), 'Fuel')
  await fuel.focus()
  await page.keyboard.press('Enter')
  await expect(txnRows(page)).toHaveCount(1)
  await expect(txnRows(page).first()).toContainText('Fill-up')
  await fuel.focus()
  await page.keyboard.press('Enter')
  await expect(txnRows(page)).toHaveCount(8)
})

test('Changing a transaction category in the list still works while a category is picked', async ({ page, isMobile }) => {
  await open(page)
  await press(row(everyday(page), 'Groceries'), isMobile)
  await expect(txnRows(page)).toHaveCount(3)
  // Move the Fresh Foods trip to Fuel: it leaves the Groceries list and shows under Fuel.
  await txnRows(page).filter({ hasText: 'Fresh Foods' }).locator('select').selectOption('semi-fuel')
  await expect(txnRows(page)).toHaveCount(2)
  await press(row(everyday(page), 'Fuel'), isMobile)
  await expect(txnRows(page)).toHaveCount(2)
  await expect(txnRows(page).filter({ hasText: 'Fresh Foods' })).toHaveCount(1)
})

test('Pressing Log on Electric, Gas or Water does not change the filter', async ({ page, request, isMobile }) => {
  // e2e/fixtures/month.json: Electric, Gas and Water (with Log buttons) and Groceries, nothing spent yet.
  await loadBudget(request, 'month')
  await page.goto('/budget/month')
  const electric = row(everyday(page), 'Electric')
  await press(electric.getByRole('button', { name: 'Log Electric' }), isMobile)
  const amount = page.getByRole('textbox', { name: 'Amount for Electric' })
  await expect(amount).toBeFocused()
  await amount.fill('84.12')
  await press(page.getByRole('button', { name: 'Add', exact: true }), isMobile)
  await expect(amount).toHaveCount(0)
  await expect(electric).toContainText('$84.12 / $100.00')
  await expect(page.locator('tr.picked')).toHaveCount(0)
  await expect(transactions(page).locator('.txn-filter')).toHaveCount(0)

  // The rest of the row still picks Electric.
  await press(electric.getByRole('cell').first(), isMobile)
  await expect(electric).toHaveAttribute('aria-current', 'true')
  await expect(txnRows(page)).toHaveCount(1)
  await expect(txnRows(page).first()).toContainText('Electric bill')
})

test('The Month page buttons still work', async ({ page, isMobile }) => {
  await open(page)

  await press(page.getByRole('button', { name: 'Import' }), isMobile)
  const importDialog = page.getByRole('dialog', { name: 'Import' })
  await expect(importDialog).toBeVisible()
  await press(importDialog.getByRole('button', { name: 'Close' }), isMobile)
  await expect(importDialog).toHaveCount(0)

  await press(page.getByRole('button', { name: 'Add transaction' }), isMobile)
  const addDialog = page.getByRole('dialog', { name: 'Add transaction' })
  await expect(addDialog).toBeVisible()
  await press(addDialog.getByRole('button', { name: 'Cancel' }), isMobile)
  await expect(addDialog).toHaveCount(0)

  await press(page.getByRole('button', { name: 'Next month' }), isMobile)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('April 2025')
  await press(page.getByRole('button', { name: 'Previous month' }), isMobile)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('March 2025')
})

test('Nothing on the Month page is wider than the screen', async ({ page, isMobile }) => {
  await open(page)
  await press(row(everyday(page), 'Groceries'), isMobile)
  await expect(txnRows(page)).toHaveCount(3)
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow).toBeLessThanOrEqual(0)
})
