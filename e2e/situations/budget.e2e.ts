import { readFileSync } from 'node:fs'
import * as XLSX from 'xlsx'
import { comeBack, day, drag, expect, month, monthName, situation, type App, type Page } from '../app'
import { book, pay, thisMonth, txn } from './book'

const card = (page: Page, title: string | RegExp) => page.locator('section.card').filter({ has: page.getByRole('heading', { name: title }) })
const line = (page: Page, title: string | RegExp, name: string) => card(page, title).getByRole('row').filter({ hasText: name })
const list = (page: Page) => card(page, /^Transactions/)
const addButton = (page: Page) => page.getByRole('button', { name: /Add transaction/ })
const toast = (page: Page) => page.getByRole('status')
const openMonth = async (page: Page) => {
  await page.goto('/budget/month')
  await expect(page.getByRole('heading', { name: 'Everyday spending' })).toBeVisible()
}
async function add(page: Page, amount: string, what: string, category?: string) {
  await addButton(page).click()
  const box = page.getByRole('dialog', { name: 'Add transaction' })
  await box.getByPlaceholder('$0.00').fill(amount)
  await box.getByPlaceholder(/What was it/).fill(what)
  if (category) await box.locator('select').first().selectOption({ label: category })
  await box.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(box).toHaveCount(0)
}
const csv = (page: Page, name: string, text: string) =>
  page.locator('input[type=file][accept*=csv]').setInputFiles({ name, mimeType: 'text/csv', buffer: Buffer.from(text) })
/** "−$1,020.50" → -1020.5 */
const dollars = (s: string | null) => Number((s ?? '').replace('−', '-').replace(/[^0-9.-]/g, ''))
const us = (d: string) => `${d.slice(5, 7)}/${d.slice(8)}/${d.slice(0, 4)}`

situation('B1', 'First purchase of the month: Ann adds $84.37 of groceries from the store', 'phone', async ({ page, app }) => {
  await app.budget(book())
  await openMonth(page)
  // Nothing has been added this month yet, and the purchase still has to land in it.
  await expect(page.getByRole('heading', { name: monthName(month()) })).toBeVisible()
  await add(page, '84.37', 'Costco', 'Groceries')
  await expect(line(page, 'Everyday spending', 'Groceries')).toContainText('$84.37 / $600.00')
  await expect(list(page)).toContainText('Costco')
  await page.reload()
  await expect(list(page)).toContainText('Costco')
})

situation('B2', 'Typing an amount the way it looks on paper: $1,234.56', 'both', async ({ page, app }) => {
  await app.budget(book())
  await openMonth(page)
  await add(page, '$1,234.56', 'New couch', 'General')
  await expect(list(page)).toContainText('$1,234.56')
})

situation('B3', 'Amounts that make no sense are refused', 'computer', async ({ page, app }) => {
  await app.budget(book())
  await openMonth(page)
  await addButton(page).click()
  const box = page.getByRole('dialog', { name: 'Add transaction' })
  for (const bad of ['', '-', '.', '1.2.3', 'abc', '0', '--5']) {
    await box.getByPlaceholder('$0.00').fill(bad)
    await expect(box.getByRole('button', { name: 'Add', exact: true }), `"${bad}"`).toBeDisabled()
  }
})

situation('B4', 'Taking something back to the store: a refund lowers what was spent', 'both', async ({ page, app }) => {
  await app.budget(book({ txns: [txn(thisMonth(), 100, 'Corner Market', 's-gro')] }))
  await openMonth(page)
  await add(page, '-20', 'Returned milk', 'Groceries')
  await expect(line(page, 'Everyday spending', 'Groceries')).toContainText('$80.00 / $600.00')
})

situation('B5', 'The electric bill comes in: log it straight from its row', 'both', async ({ page, app }) => {
  await app.budget(book())
  await openMonth(page)
  await page.getByRole('button', { name: 'Log Electric' }).click()
  await page.getByLabel('Amount for Electric').fill('98.40')
  await page.keyboard.press('Enter')
  await expect(line(page, 'Everyday spending', 'Electric')).toContainText('$98.40 / $120.00')
})

situation('B6', 'Adding a receipt found in a coat pocket from last month', 'computer', async ({ page, app }) => {
  await app.budget(book({ txns: [txn(thisMonth(), 10, 'Gum', 's-gro')] }))
  await openMonth(page)
  await addButton(page).click()
  const box = page.getByRole('dialog', { name: 'Add transaction' })
  await box.getByPlaceholder('$0.00').fill('45')
  await box.getByPlaceholder(/What was it/).fill('Old receipt')
  await box.locator('input[type=date]').fill(`${month(-1)}-20`)
  await box.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(list(page)).not.toContainText('Old receipt')
  await page.getByRole('button', { name: 'Previous month' }).click()
  await expect(list(page)).toContainText('Old receipt')
})

situation('B7', 'Typed $480 instead of $48: fix the amount without deleting it', 'both', async ({ page, app }) => {
  await app.budget(book({ txns: [txn(thisMonth(), 480, 'Shoe store', 's-gro')] }))
  await openMonth(page)
  await list(page).getByRole('button', { name: /Shoe store/ }).click()
  const box = page.getByRole('dialog', { name: 'Edit transaction' })
  await expect(box.getByPlaceholder('$0.00')).toHaveValue('480')
  await box.getByPlaceholder('$0.00').fill('48')
  await box.getByRole('button', { name: 'Save' }).click()
  await expect(list(page)).toContainText('$48.00')
  await expect(line(page, 'Everyday spending', 'Groceries')).toContainText('$48.00 / $600.00')
})

situation('B8', 'Deleted the wrong transaction: Undo brings it back', 'both', async ({ page, app }) => {
  await app.budget(book({ txns: [txn(thisMonth(), 61.5, 'Vet visit', 'b-gen')] }))
  await openMonth(page)
  await list(page).getByRole('listitem').filter({ hasText: 'Vet visit' }).getByRole('button', { name: /Delete/ }).click()
  await expect(list(page)).not.toContainText('Vet visit')
  await toast(page).getByRole('button', { name: 'Undo' }).click()
  await expect(list(page)).toContainText('Vet visit')
  await page.reload()
  await expect(list(page)).toContainText('Vet visit')
})

situation('B9', 'Importing the same bank download twice does not double anything', 'computer', async ({ page, app }) => {
  await app.budget(book())
  const file = `Date,Description,Amount\n${us(day(-3))},KROGER #123,-54.20\n${us(day(-2))},SHELL OIL 5522,-38.00\n`
  await page.goto('/budget/import')
  await csv(page, 'bank.csv', file)
  await page.getByRole('button', { name: /^Import 2/ }).click()
  await expect(page.getByText(/Imported 2 transactions/)).toBeVisible()
  await csv(page, 'bank.csv', file)
  await expect(page.getByText(/2 look like duplicates/)).toBeVisible()
  await expect(page.getByRole('button', { name: /^Import 0/ })).toBeDisabled()
})

situation('B10', 'A credit card download, where purchases are positive numbers, comes in as spending', 'computer', async ({ page, app }) => {
  await app.budget(book())
  await page.goto('/budget/import')
  await csv(page, 'card.csv', `Transaction Date,Description,Amount\n${us(day(-3))},TARGET,40.10\n${us(day(-2))},NETFLIX,15.49\n${us(day(-1))},PAYMENT THANK YOU,-300.00\n`)
  const rows = page.locator('.txn-list.review li')
  await expect(rows).toHaveCount(3)
  await expect(rows.nth(0)).toContainText('$40.10')
  await expect(rows.nth(0)).not.toContainText('+')
  await expect(rows.nth(2)).toContainText('+$300.00')
})

situation('B11', 'A messy bank file: title lines, blank rows, commas in names, ($12.50)', 'computer', async ({ page, app }) => {
  await app.budget(book())
  await page.goto('/budget/import')
  await csv(page, 'messy.csv', `First Bank,,\nAccount 1234,,\n,,\nDate,Description,Amount\n${us(day(-4))},"SMITH, JONES & CO",(12.50)\n,,\n${us(day(-3))},"Joe's ""Best"" Tacos","-1,020.00"\nTotal,,-1032.50\n`)
  const rows = page.locator('.txn-list.review li')
  await expect(rows).toHaveCount(2)
  await expect(rows.nth(0)).toContainText('SMITH, JONES & CO')
  await expect(rows.nth(0)).toContainText('$12.50')
  await expect(rows.nth(1)).toContainText('Joe\'s "Best" Tacos')
  await expect(rows.nth(1)).toContainText('$1,020.00')
})

situation('B12', 'Put Kroger in Groceries once and the next Kroger lands there by itself', 'both', async ({ page, app }) => {
  await app.budget(book({ txns: [txn(thisMonth(), 30, 'KROGER #0412 HARRISBURG')] }))
  await openMonth(page)
  await expect(page.getByText('1 needs a category')).toBeVisible()
  await card(page, /needs a category/).locator('select').selectOption({ label: 'Groceries' })
  await expect(page.getByText(/needs a category/)).toHaveCount(0)
  await addButton(page).click()
  const box = page.getByRole('dialog', { name: 'Add transaction' })
  await box.getByPlaceholder(/What was it/).fill('Kroger Harrisburg')
  await expect(box.locator('select').first()).toHaveValue('s-gro')
})

situation('B13', 'Internet goes up from $60 to $75: this month changes, past months keep $60', 'computer', async ({ page, app }) => {
  await app.budget(book({ txns: [txn(thisMonth(), 5, 'Gum', 's-gro')] }))
  await page.goto('/budget/banks')
  const before = await page.locator('.stat', { hasText: 'Savings banks' }).locator('.stat-value').textContent()
  await page.goto('/budget/setup')
  const amount = card(page, 'Fixed bills').getByRole('row').nth(2).locator('input').nth(1)
  await expect(amount).toHaveValue('60')
  await amount.fill('75')
  await amount.blur()
  await expect(page.locator('.sync')).toHaveText('Saved')
  await openMonth(page)
  await expect(line(page, 'Fixed bills', 'Internet')).toContainText('$75.00')
  await page.getByRole('button', { name: 'Previous month' }).click()
  await expect(line(page, 'Fixed bills', 'Internet')).toContainText('$60.00')
  // Only this month's $15 comes off the banks, not every month's.
  await page.goto('/budget/banks')
  const after = await page.locator('.stat', { hasText: 'Savings banks' }).locator('.stat-value').textContent()
  expect(dollars(before) - dollars(after)).toBeCloseTo(15, 2)
})

situation('B14', 'Paid off the car: remove the loan in Setup and past months still show it', 'computer', async ({ page, app }) => {
  await app.budget(book({ categories: [{ id: 'f-loan', name: 'Car loan', kind: 'fixed', amount: 300 }], txns: [txn(`${month(-1)}-05`, 300, 'Car loan payment', 'f-loan'), txn(thisMonth(), 5, 'Gum', 's-gro')] }))
  await page.goto('/budget/setup')
  await card(page, 'Fixed bills').getByRole('button', { name: 'Remove Car loan' }).click()
  await expect(page.locator('.sync')).toHaveText('Saved')
  await openMonth(page)
  await expect(line(page, 'Fixed bills', 'Car loan')).toHaveCount(0)
  await page.getByRole('button', { name: 'Previous month' }).click()
  await expect(line(page, 'Fixed bills', 'Car loan')).toContainText('$300.00')
})

situation('B15', 'Removed a category by mistake: bring it back in Setup', 'both', async ({ page, app }) => {
  await app.budget(book())
  await page.goto('/budget/setup')
  const fixed = card(page, 'Fixed bills')
  await fixed.getByRole('button', { name: 'Remove Internet' }).click()
  await fixed.getByText(/Removed \(1\)/).click()
  await fixed.getByRole('button', { name: 'Bring back Internet' }).click()
  await expect(fixed.getByRole('row').nth(2).locator('input').first()).toHaveValue('Internet')
})

situation('B16', 'Renaming a category renames it everywhere', 'computer', async ({ page, app }) => {
  await app.budget(book({ txns: [txn(thisMonth(), 40, 'Shell', 's-fuel')] }))
  await page.goto('/budget/setup')
  const name = card(page, 'Everyday spending').getByRole('row').nth(2).locator('input').first()
  await expect(name).toHaveValue('Fuel')
  await name.fill('Gas for cars')
  await name.blur()
  await expect(page.locator('.sync')).toHaveText('Saved')
  await openMonth(page)
  await expect(line(page, 'Everyday spending', 'Gas for cars')).toContainText('$40.00 / $200.00')
})

situation('B17', "This month's paycheck pays for next month", 'both', async ({ page, app }) => {
  await app.budget(book())
  await openMonth(page)
  await addButton(page).click()
  const box = page.getByRole('dialog', { name: 'Add transaction' })
  await box.getByRole('button', { name: 'Income' }).click()
  await box.getByPlaceholder('$0.00').fill('5250')
  await box.getByPlaceholder(/What was it/).fill('Paycheck')
  await box.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.getByText(new RegExp(`\\$5,250.00 income received this month funds ${monthName(month(1), { month: 'long' })}`))).toBeVisible()
  await page.getByRole('button', { name: 'Next month' }).click()
  await expect(page.locator('.stat', { hasText: /^Income/ })).toContainText('$5,250.00')
})

situation('B18', 'Bank shares that add up to more than 100% are pointed out', 'computer', async ({ page, app }) => {
  await app.budget(book())
  await page.goto('/budget/setup')
  const banks = card(page, 'Savings banks')
  await expect(banks).toContainText('Shares add up to 80%')
  const share = banks.getByRole('row').nth(1).locator('input').nth(1)
  await share.fill('90')
  await share.blur()
  await expect(banks).toContainText('Shares add up to 120%')
  await expect(banks).toContainText('more than 100%')
})

situation('B19', 'A trip costs more than the Vacation bank holds: it shows how far below zero', 'both', async ({ page, app }) => {
  await app.budget(book({ txns: [txn(thisMonth(), 9000, 'Beach house', 'b-vac')] }))
  await page.goto('/budget/banks')
  const row = page.locator('.bar-row', { hasText: 'Vacation' })
  await expect(row.locator('.bar-amount')).toContainText(/[-−]\$/)
  await expect(page.locator('.stat', { hasText: 'Savings banks' })).toContainText('below zero')
})

situation('B20', 'Month end: type what is in each account and see short or over', 'both', async ({ page, app }) => {
  await app.budget(book())
  await page.goto('/budget/close')
  await expect(page.getByRole('heading', { name: `Close ${monthName(month(-1))}` })).toBeVisible()
  await page.getByLabel(/Checking/).fill('4000')
  await page.getByLabel(/Savings account/).fill('$1,500.50')
  await page.getByLabel(/Owed on credit cards/).fill('250')
  await expect(page.locator('.stat', { hasText: 'Cash after cards' })).toContainText('$5,250.50')
  await page.getByRole('button', { name: /^Close / }).click()
  await expect(page.getByText(/Closed \d+\/\d+\/\d+/)).toBeVisible()
  await page.reload()
  await expect(page.getByLabel(/Savings account/)).toHaveValue('1500.5')
})

situation('B21', 'Adding to a month that was already closed says so', 'computer', async ({ page, app }) => {
  await app.budget(book({ closes: [{ month: month(-1), closedAt: `${day(-1)}T12:00:00.000Z`, balances: { 'a-chk': 4000 }, cardsOwed: 0 }] }))
  await openMonth(page)
  await page.getByRole('button', { name: 'Previous month' }).click()
  await expect(page.getByText(/Closed on/)).toBeVisible()
})

situation('B22', 'History: tap a number to see what made it up', 'both', async ({ page, app }) => {
  await app.budget(book())
  await page.goto('/budget/history')
  await page.getByRole('row').filter({ hasText: 'Groceries' }).getByRole('link', { name: '$580' }).first().click()
  await expect(page.getByText('Corner Market')).toBeVisible()
  await expect(page.getByText('$580.00').first()).toBeVisible()
})

situation('B23', 'Restoring a backup asks first, because it replaces everything', 'computer', async ({ page, app }) => {
  await app.budget(book({ txns: [txn(thisMonth(), 12, 'Added today', 's-gro')] }))
  await page.goto('/budget/setup')
  await page.locator('input[type=file][accept*=json]').setInputFiles({ name: 'old.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(book())) })
  const ask = page.getByRole('alertdialog')
  await expect(ask).toBeVisible()
  await ask.getByRole('button', { name: 'Cancel' }).click()
  await openMonth(page)
  await expect(list(page)).toContainText('Added today')
})

situation('B24', 'Picking the wrong file for a restore changes nothing', 'computer', async ({ page, app }) => {
  await app.budget(book({ txns: [txn(thisMonth(), 12, 'Added today', 's-gro')] }))
  await page.goto('/budget/setup')
  await page.locator('input[type=file][accept*=json]').setInputFiles({ name: 'photo.json', mimeType: 'application/json', buffer: Buffer.from('not json at all') })
  await expect(page.getByText(/Couldn't restore that file/)).toBeVisible()
  await openMonth(page)
  await expect(list(page)).toContainText('Added today')
})

situation('B25', 'What did we spend on fuel this month? Tap Fuel to see only that', 'both', async ({ page, app }) => {
  await app.budget(book({ txns: [txn(thisMonth(), 40, 'Shell', 's-fuel'), txn(thisMonth(), 55, 'Corner Market', 's-gro')] }))
  await openMonth(page)
  await line(page, 'Everyday spending', 'Fuel').click()
  await expect(list(page)).toContainText('Shell')
  await expect(list(page)).not.toContainText('Corner Market')
  await list(page).getByRole('button', { name: 'Show all' }).click()
  await expect(list(page)).toContainText('Corner Market')
})

situation('B26', 'How much have we ever spent at Corner Market? Search every month at once', 'both', async ({ page, app }) => {
  await app.budget(book({ txns: [txn(thisMonth(), 20, 'Corner Market', 's-gro')] }))
  await page.goto('/budget/transactions')
  await page.getByRole('searchbox', { name: 'Search transactions' }).fill('corner')
  await expect(page.getByText('Corner Market')).toHaveCount(3)
  await expect(page.getByText('$1,100.00').first()).toBeVisible()
})

situation('B27', 'One Costco trip, two categories: split $120 into groceries and household', 'both', async ({ page, app }) => {
  await app.budget(book())
  await openMonth(page)
  await addButton(page).click()
  const box = page.getByRole('dialog', { name: 'Add transaction' })
  await box.getByPlaceholder('$0.00').fill('120')
  await box.getByPlaceholder(/What was it/).fill('Costco')
  await box.getByRole('button', { name: 'Split' }).click()
  await box.getByLabel('Category 1').selectOption({ label: 'Groceries' })
  await box.getByLabel('Amount 1').fill('90')
  await box.getByLabel('Category 2').selectOption({ label: 'General' })
  await expect(box.getByLabel('Amount 2')).toHaveValue('30')
  await box.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(line(page, 'Everyday spending', 'Groceries')).toContainText('$90.00 / $600.00')
  await expect(list(page).getByText('Costco')).toHaveCount(2)
})

situation('B28', 'Move $200 from General to Vacation', 'both', async ({ page, app }) => {
  await app.budget(book())
  await page.goto('/budget/banks')
  const amount = async (name: string) => dollars(await page.locator('.bar-row', { hasText: name }).locator('.bar-amount').textContent())
  await expect(page.locator('.bar-row', { hasText: 'Vacation' })).toBeVisible()
  const [vac, gen] = [await amount('Vacation'), await amount('General')]
  await page.getByRole('button', { name: 'Move money' }).click()
  const box = page.getByRole('dialog', { name: 'Move money' })
  await box.getByLabel('From').selectOption({ label: 'General' })
  await box.getByLabel('To', { exact: true }).selectOption({ label: 'Vacation' })
  await box.getByLabel('Amount').fill('200')
  await box.getByRole('button', { name: 'Move', exact: true }).click()
  await expect.poll(() => amount('Vacation')).toBeCloseTo(vac + 200, 2)
  await expect.poll(() => amount('General')).toBeCloseTo(gen - 200, 2)
})

situation('B29', 'Both of us add a purchase at the same moment and both are kept', 'both', async ({ page, ann, app }) => {
  await app.budget(book())
  await openMonth(page)
  await openMonth(ann)
  await Promise.all([add(page, '10', 'Will coffee', 'General'), add(ann, '12', 'Ann lunch', 'General')])
  await comeBack(page)
  await comeBack(ann)
  for (const p of [page, ann]) {
    await expect(list(p)).toContainText('Will coffee')
    await expect(list(p)).toContainText('Ann lunch')
  }
})

situation('B30', 'Will changes Setup while Ann adds spending: neither loses anything', 'computer', async ({ page, ann, app }) => {
  await app.budget(book())
  await page.goto('/budget/setup')
  await openMonth(ann)
  const amount = card(page, 'Everyday spending').getByRole('row').nth(1).locator('input').nth(1)
  await amount.fill('650')
  await add(ann, '33', 'Ann groceries', 'Groceries')
  await amount.blur()
  await expect(page.locator('.sync')).toHaveText('Saved')
  await comeBack(ann)
  await expect(line(ann, 'Everyday spending', 'Groceries')).toContainText('$33.00 / $650.00')
})

situation('B31', 'Changing an amount in Setup and closing the tab right away still saves it', 'computer', async ({ page, app }) => {
  await app.budget(book())
  await page.goto('/budget/setup')
  const amount = card(page, 'Everyday spending').getByRole('row').nth(1).locator('input').nth(1)
  await amount.fill('725')
  await amount.blur()
  await page.goto('about:blank')
  await page.goto('/budget/setup')
  await expect(card(page, 'Everyday spending').getByRole('row').nth(1).locator('input').nth(1)).toHaveValue('725')
})

situation('B32', 'When Ann adds something on her phone it says Ann, not Will', 'both', async ({ ann, app }) => {
  await app.budget(book())
  await openMonth(ann)
  await add(ann, '9', 'Smoothie', 'General')
  await expect(list(ann).getByRole('listitem').filter({ hasText: 'Smoothie' })).toContainText('Ann')
})

situation('B33', 'A bigger paycheck raises the 10% tithing budget by itself', 'computer', async ({ page, app }) => {
  await app.budget(book({ txns: [pay(`${month(-1)}-28`, 1000)] }))
  await openMonth(page)
  await expect(line(page, 'Everyday spending', 'Tithing')).toContainText('/ $600.00')
})

situation('B34', 'The Import page fits a phone screen', 'phone', async ({ page, app }) => {
  await app.budget(book())
  await page.goto('/budget/import')
  await expect(page.getByRole('heading', { name: 'Import', exact: true })).toBeVisible()
  const cards = await page.locator('section.card').evaluateAll((els) => els.map((el) => el.scrollWidth - el.clientWidth))
  expect(Math.max(...cards)).toBeLessThanOrEqual(0)
})

situation('B35', 'Internet goes up next month: set it now, this month stays as it is', 'computer', async ({ page, app }) => {
  await app.budget(book())
  await page.goto('/budget/setup')
  await page.getByLabel('Changes below count from').selectOption({ label: `${monthName(month(1), { month: 'long' })} (next month)` })
  await page.getByLabel('Internet: monthly').fill('75')
  await page.getByLabel('Internet: monthly').blur()
  await expect(page.locator('.sync')).toHaveText('Saved')
  await openMonth(page)
  await expect(line(page, 'Fixed bills', 'Internet')).toContainText('$60.00')
  await page.getByRole('button', { name: 'Next month' }).click()
  await expect(line(page, 'Fixed bills', 'Internet')).toContainText('$75.00')
})

situation('B36', 'Internet was typed in wrong from the start: fix it in every month', 'computer', async ({ page, app }) => {
  await app.budget(book())
  await page.goto('/budget/setup')
  await page.getByLabel('Changes below count from').selectOption({ label: 'the beginning, every month' })
  await page.getByLabel('Internet: monthly').fill('65')
  await page.getByLabel('Internet: monthly').blur()
  await expect(page.locator('.sync')).toHaveText('Saved')
  await openMonth(page)
  await page.getByRole('button', { name: 'Previous month' }).click()
  await expect(line(page, 'Fixed bills', 'Internet')).toContainText('$65.00')
})

situation('B37', 'A purchase belongs in last month: change its date, and the app says where it went', 'both', async ({ page, app }) => {
  await app.budget(book({ txns: [txn(thisMonth(), 40, 'Late receipt', 's-fuel')] }))
  await openMonth(page)
  await list(page).getByRole('button', { name: /Late receipt/ }).click()
  const box = page.getByRole('dialog', { name: 'Edit transaction' })
  await box.getByLabel('Date').fill(`${month(-1)}-20`)
  await box.getByRole('button', { name: 'Save' }).click()
  await expect(list(page)).not.toContainText('Late receipt')
  await expect(line(page, 'Everyday spending', 'Fuel')).toContainText('$0.00 / $200.00')
  await toast(page).filter({ hasText: `Saved in ${monthName(month(-1))}` }).getByRole('button', { name: 'Show' }).click()
  await expect(page.getByRole('heading', { name: monthName(month(-1)) })).toBeVisible()
  await expect(list(page)).toContainText('Late receipt')
})

situation('B38', 'Setting up banks, a goal and accounts on a phone: every field can be read and typed in', 'phone', async ({ page, app }) => {
  await app.budget(book({ categories: [{ id: 'g-baby', name: 'Baby fund', kind: 'goal', target: 1200, startMonth: month(-1), endMonth: month(10) }] }))
  await page.goto('/budget/setup')
  for (const title of ['Savings banks', 'Savings goals', 'Accounts']) {
    const fields = card(page, title).locator('input:not([type=checkbox], [type=radio]), select')
    await expect(fields.first()).toBeVisible()
    for (const f of await fields.all()) expect((await f.boundingBox())!.width, title).toBeGreaterThan(80)
    expect(await card(page, title).evaluate((el) => el.scrollWidth - el.clientWidth), title).toBeLessThanOrEqual(0)
  }
  await page.getByLabel('Vacation: full at').fill('3,500')
  await page.getByLabel('Vacation: full at').blur()
  await expect(page.locator('.sync')).toHaveText('Saved')
  await page.goto('/budget/banks')
  await expect(page.locator('.bar-row', { hasText: 'Vacation' })).toContainText('3,500')
})

situation('B39', 'Restoring a backup saves what was there first, so there is a way back', 'computer', async ({ page, app }) => {
  await app.budget(book({ txns: [txn(thisMonth(), 12, 'Only in the old one', 's-gro')] }))
  await page.goto('/budget/setup')
  await page.locator('input[type=file][accept*=json]').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(book())) })
  const saved = page.waitForEvent('download')
  await page.getByRole('alertdialog').getByRole('button', { name: 'Replace' }).click()
  const file = await (await saved).createReadStream()
  let text = ''
  for await (const part of file) text += part
  expect(text).toContain('Only in the old one')
  await expect(toast(page)).toContainText('in your downloads')
  await openMonth(page)
  await expect(list(page)).not.toContainText('Only in the old one')
})

situation('B40', 'The card statement shows Costco as one $120 line, but it was already added and split: it is recognized', 'computer', async ({ page, app }) => {
  const half = { batchId: 'split-costco' }
  await app.budget(book({ txns: [{ ...txn(day(-3), 90, 'Costco', 's-gro'), ...half }, { ...txn(day(-3), 30, 'Costco', 'b-gen'), ...half }] }))
  await page.goto('/budget/import')
  await csv(page, 'card.csv', `Date,Description,Amount\n${us(day(-3))},COSTCO,-120.00\n${us(day(-2))},SHELL OIL,-41.00\n`)
  const rows = page.locator('.txn-list.review li')
  await expect(rows).toHaveCount(2)
  await expect(rows.nth(0)).toContainText('duplicate?')
  await expect(rows.nth(0).getByRole('checkbox')).not.toBeChecked()
  await expect(rows.nth(1).getByRole('checkbox')).toBeChecked()
})

situation('B41', 'An imported $87 Target line was three things: split it afterwards', 'both', async ({ page, app }) => {
  await app.budget(book({ txns: [txn(thisMonth(), 87, 'TARGET 00123', 's-gro', { source: 'import' })] }))
  await openMonth(page)
  await list(page).getByRole('button', { name: /TARGET/ }).click()
  const box = page.getByRole('dialog', { name: 'Edit transaction' })
  await box.getByRole('button', { name: 'Split' }).click()
  await expect(box.getByLabel('Category 1')).toHaveValue('s-gro')
  await box.getByLabel('Amount 1').fill('40')
  await box.getByLabel('Category 2').selectOption({ label: 'Fuel' })
  await box.getByRole('button', { name: '+ Another category' }).click()
  await box.getByLabel('Amount 2').fill('60')
  await expect(box).toContainText('$13.00 too much')
  await expect(box.getByRole('button', { name: 'Save' })).toBeDisabled()
  await box.getByLabel('Amount 2').fill('20.50')
  await box.getByLabel('Category 3').selectOption({ label: 'Car' })
  await expect(box.getByLabel('Amount 3')).toHaveValue('26.50')
  await box.getByRole('button', { name: 'Save' }).click()
  await expect(line(page, 'Everyday spending', 'Groceries')).toContainText('$40.00 / $600.00')
  await expect(line(page, 'Everyday spending', 'Fuel')).toContainText('$20.50 / $200.00')
  await expect(line(page, 'Savings banks this month', 'Car')).toContainText('$26.50')
  await expect(list(page).getByText('TARGET')).toHaveCount(3)
  await page.reload()
  await expect(list(page).getByText('TARGET')).toHaveCount(3)
})

situation('B42', 'Moved the wrong amount: change it, delete it, and get it back', 'both', async ({ page, app }) => {
  await app.budget(book({ txns: [txn(thisMonth(), 5, 'Gum', 's-gro')] }))
  await openMonth(page)
  const banks = card(page, 'Savings banks this month')
  await banks.getByRole('button', { name: 'Move money' }).click()
  const box = page.getByRole('dialog', { name: 'Move money' })
  await box.getByLabel('From').selectOption({ label: 'Vacation' })
  await box.getByLabel('To', { exact: true }).selectOption({ label: 'Car' })
  await box.getByLabel('Amount').fill('500')
  await box.getByLabel('Note').fill('New brakes')
  await box.getByRole('button', { name: 'Move', exact: true }).click()
  await expect(line(page, 'Savings banks this month', 'Car')).toContainText('$500.00 moved in')
  await list(page).getByRole('button', { name: /Vacation to Car/ }).click()
  await box.getByLabel('Amount').fill('50')
  await box.getByRole('button', { name: 'Save' }).click()
  await expect(line(page, 'Savings banks this month', 'Car')).toContainText('$50.00 moved in')
  await list(page).getByRole('listitem').filter({ hasText: 'New brakes' }).getByRole('button', { name: 'Delete' }).click()
  await expect(banks).not.toContainText('moved in')
  await expect(toast(page)).toContainText('Deleted the move')
  await toast(page).getByRole('button', { name: 'Undo' }).last().click()
  await page.reload()
  await expect(line(page, 'Savings banks this month', 'Car')).toContainText('$50.00 moved in')
  await expect(line(page, 'Savings banks this month', 'Vacation')).toContainText('$50.00 moved out')
})

situation('B43', 'Why does Vacation hold this much? Its page shows month by month, and what was spent', 'both', async ({ page, app }) => {
  await app.budget(book({ txns: [txn(`${month(-1)}-12`, 300, 'Cabin deposit', 'b-vac')] }))
  await page.goto('/budget/banks')
  const now = await page.locator('.bar-row', { hasText: 'Vacation' }).locator('.bar-amount').textContent()
  await page.getByRole('link', { name: 'Vacation' }).click()
  await expect(page.getByRole('heading', { name: 'Vacation' })).toBeVisible()
  const last = page.getByRole('row').filter({ has: page.getByRole('link', { name: monthName(month(-1)) }) })
  await expect(last).toContainText('$300.00')
  // The newest month ends with what Banks says it holds.
  await expect(page.getByRole('row').filter({ has: page.getByRole('link') }).first()).toContainText(now!)
  await last.getByRole('link').click()
  await expect(page.getByRole('heading', { name: monthName(month(-1)) })).toBeVisible()
  await expect(list(page)).toContainText('Showing only Vacation')
  await expect(list(page)).toContainText('Cabin deposit')
})

situation('B44', 'Removing a bank that still holds money: it asks where that should go', 'both', async ({ page, app }) => {
  await app.budget(book())
  await page.goto('/budget/setup')
  await page.getByRole('button', { name: 'Remove Car' }).click()
  const box = page.getByRole('dialog', { name: 'Remove Car' })
  await expect(box).toContainText('still holds')
  const holds = dollars(await box.getByLabel('Amount').inputValue())
  expect(holds).toBeGreaterThan(0)
  // Changing your mind leaves everything as it was.
  await box.getByRole('button', { name: 'Cancel' }).click()
  await page.getByRole('button', { name: 'Remove Car' }).click()
  await box.getByLabel('To', { exact: true }).selectOption({ label: 'Vacation' })
  await box.getByRole('button', { name: 'Move and remove' }).click()
  await expect(card(page, 'Savings banks').getByText('Removed (1)')).toBeVisible()
  await expect(page.locator('.sync')).toHaveText('Saved')
  await page.goto('/budget/banks')
  await expect(page.locator('.bar-row', { hasText: 'Vacation' })).toBeVisible()
  await expect(page.locator('.bar-row', { hasText: 'Car' })).toHaveCount(0)
  await page.getByRole('link', { name: 'Vacation' }).click()
  await expect(page.getByRole('table')).toContainText(holds.toLocaleString('en-US', { style: 'currency', currency: 'USD' }))
})

situation('B45', 'Fuel first, then Groceries: drag the rows in Setup and Month shows them that way', 'both', async ({ page, app }) => {
  await app.budget(book())
  await page.goto('/budget/setup')
  const rows = (title: string) => card(page, title).locator('tbody tr')
  const handle = (name: string) => page.getByRole('button', { name: `Move ${name}`, exact: true })
  await rows('Everyday spending').first().evaluate((el) => el.scrollIntoView({ block: 'center' }))
  if (page.viewportSize()!.width > 700) await drag(page, handle('Fuel'), rows('Everyday spending').first(), 0.1)
  else {
    const touch = await page.context().newCDPSession(page)
    const [from, to] = [(await handle('Fuel').boundingBox())!, (await rows('Everyday spending').first().boundingBox())!]
    const x = from.x + from.width / 2
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: from.y + from.height / 2 }] })
    for (let i = 1; i <= 6; i++) await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + 40, y: from.y + from.height / 2 + ((to.y + 4 - from.y - from.height / 2) * i) / 6 }] })
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  }
  const first = card(page, 'Everyday spending').getByLabel('Name').first()
  await expect(first).toHaveValue('Fuel')
  // The arrow keys on the handle do it too.
  await handle('Tithing').focus()
  await page.keyboard.press('ArrowUp')
  await expect(card(page, 'Everyday spending').getByLabel('Name').nth(2)).toHaveValue('Tithing')
  await expect(page.locator('.sync')).toHaveText('Saved')
  await openMonth(page)
  await expect(card(page, 'Everyday spending').getByRole('row')).toHaveText([/^Fuel/, /^Groceries/, /^Tithing/, /^Electric/])
})

situation('B46', 'Tax time: everything we gave last year, as a file for the spreadsheet', 'computer', async ({ page, app }) => {
  const year = Number(month().slice(0, 4)) - 1
  await app.budget(book({ txns: [txn(`${year}-03-02`, 500, 'Church, spring', 's-tithe'), txn(`${year}-10-02`, 250.5, 'Church', 's-tithe'), txn(`${year}-10-03`, 60, 'Shell', 's-fuel'), txn(thisMonth(), 700, 'Church', 's-tithe')] }))
  await page.goto('/budget/transactions')
  // The first one is the filter; every transaction in the list has its own.
  await page.getByLabel('Category', { exact: true }).first().selectOption({ label: 'Tithing' })
  await page.getByLabel('When').selectOption({ label: `All of ${year}` })
  await expect(page.getByText('$750.50').first()).toBeVisible()
  const saved = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download' }).click()
  const file = await saved
  expect(file.suggestedFilename()).toMatch(/^transactions-.*\.csv$/)
  let text = ''
  for await (const part of await file.createReadStream()) text += part
  expect(text.trim().split('\r\n')).toEqual(['Date,What,Amount,Spent or income,Category,Who', `${year}-10-02,Church,250.50,Spent,Tithing,`, `${year}-03-02,"Church, spring",500.00,Spent,Tithing,`])
})

situation('B47', 'I remember paying $84.37 for something: find it, and fix its category right there', 'both', async ({ page, app }) => {
  await app.budget(book({ txns: [txn(`${month(-2)}-19`, 84.37, 'Hardware store', 's-gro'), txn(thisMonth(), 84, 'Shoes', 'b-gen')] }))
  await page.goto('/budget/transactions?q=84.37')
  const item = page.getByRole('listitem').filter({ hasText: 'Hardware store' })
  await expect(page.getByRole('listitem')).toHaveCount(1)
  await item.getByLabel('Category').selectOption({ label: 'General' })
  await expect(page.locator('.sync')).toHaveText('Saved')
  await page.goto('/budget/history')
  await expect(page.getByRole('row').filter({ hasText: 'General' }).first()).toContainText('$84')
})

situation('B48', 'Will moves money while Ann looks at the banks: Ann sees it too', 'both', async ({ page, ann, app }) => {
  await app.budget(book())
  const amount = async (p: Page) => dollars(await p.locator('.bar-row', { hasText: 'Car' }).locator('.bar-amount').textContent())
  for (const p of [page, ann]) {
    await p.goto('/budget/banks')
    await expect(p.locator('.bar-row', { hasText: 'Car' })).toBeVisible()
  }
  const before = await amount(ann)
  await page.getByRole('button', { name: 'Move money' }).click()
  const box = page.getByRole('dialog', { name: 'Move money' })
  await box.getByLabel('From').selectOption({ label: 'General' })
  await box.getByLabel('To', { exact: true }).selectOption({ label: 'Car' })
  await box.getByLabel('Amount').fill('75.25')
  await page.keyboard.press('Enter')
  await expect(page.locator('.sync')).toHaveText('Saved')
  await comeBack(ann)
  await expect.poll(() => amount(ann)).toBeCloseTo(before + 75.25, 2)
})

situation('B49', 'Long-press the app on the phone and pick Add transaction', 'phone', async ({ page, app }) => {
  await app.budget(book())
  const shortcuts = ((await (await page.request.get('/manifest.webmanifest')).json()) as { shortcuts: { name: string; url: string }[] }).shortcuts
  await page.goto(shortcuts.find((s) => s.name === 'Add transaction')!.url)
  const box = page.getByRole('dialog', { name: 'Add transaction' })
  await box.getByPlaceholder('$0.00').fill('18.20')
  await box.getByPlaceholder(/What was it/).fill('Bakery')
  await box.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(box).toHaveCount(0)
  await expect(page.getByRole('main')).toContainText('Bakery')
  // It asked once: a reload is just the month.
  await page.reload()
  await expect(page.getByRole('main')).toContainText('Bakery')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.goto(shortcuts.find((s) => s.name === 'Add task')!.url)
  await expect(page.getByRole('dialog', { name: 'Quick add' })).toBeVisible()
})

// ---- the second round ----

const dialog = (page: Page, name = 'Add transaction') => page.getByRole('dialog', { name })
const saved = async (app: App) => (await app.send('get', '/budget/export')) as unknown as { txns: Record<string, unknown>[]; closes: Record<string, unknown>[]; categories: Record<string, unknown>[] }
const stat = (page: Page, label: string | RegExp) => page.locator('.stat').filter({ hasText: label }).locator('.stat-value')

situation('B50', 'The very first time: an empty budget says how to begin', 'both', async ({ page, app }) => {
  await page.goto('/budget')
  const begin = card(page, 'Getting started')
  await expect(begin.getByRole('listitem')).toHaveCount(4)
  // First the amounts,
  await begin.getByRole('link', { name: 'Setup' }).click()
  const amount = card(page, 'Fixed bills').getByLabel(/: monthly$/).first()
  await amount.fill('1500')
  await amount.blur()
  await page.goBack()
  await expect(begin.locator('li.done')).toHaveCount(1)
  // then where the money is,
  await begin.getByRole('button', { name: /^Start / }).click()
  const start = page.getByRole('dialog', { name: /^Start / })
  await start.getByLabel('Checking').fill('800')
  await start.getByRole('button', { name: 'Next' }).click()
  await start.getByRole('button', { name: 'Next' }).click()
  await start.getByRole('button', { name: 'Put it in General' }).click()
  await start.getByRole('button', { name: 'Done' }).click()
  await expect(begin.locator('li.done')).toHaveCount(2)
  // then last month's pay,
  await begin.getByRole('button', { name: /pay/ }).click()
  await expect(dialog(page).getByRole('button', { name: 'Income' })).toHaveAttribute('aria-pressed', 'true')
  await dialog(page).getByPlaceholder('$0.00').fill('5000')
  await dialog(page).getByRole('button', { name: 'Add', exact: true }).click()
  await expect(stat(page, /^Income/)).toHaveText('$5,000.00')
  // and what was spent. After that it's not needed any more.
  await begin.getByRole('button', { name: 'Add a purchase' }).click()
  await dialog(page).getByPlaceholder('$0.00').fill('12')
  await dialog(page).getByRole('button', { name: 'Add', exact: true }).click()
  await expect(begin).toHaveCount(0)
  await expect.poll(async () => (await saved(app)).txns.length).toBe(2)
})

situation('B51', 'Imported the wrong file: take the whole import back at once', 'both', async ({ page, app }) => {
  await app.budget(book())
  await page.goto('/budget/import')
  const d = us(thisMonth())
  await csv(page, 'wrong-account.csv', `Date,Description,Amount\n${d},SOMEONE ELSES STORE,-54.20\n${d},AND ANOTHER,-20.00\n${d},A THIRD,-5.00\n`)
  await page.getByRole('button', { name: 'Import 3 transactions' }).click()
  await expect.poll(async () => (await saved(app)).txns.length).toBe(8)
  await toast(page).getByRole('button', { name: 'Undo' }).click()
  await expect.poll(async () => (await saved(app)).txns.length).toBe(5)
  await openMonth(page)
  await expect(list(page)).toContainText('Nothing yet')
})

situation('B52', 'A bank file with money out and money in side by side, and dates like 1/5/27', 'computer', async ({ page, app }) => {
  await app.budget(book())
  await page.goto('/budget/import')
  const [y, m, d] = thisMonth().split('-').map(Number)
  const short = `${m}/${d}/${y % 100}`
  await csv(page, 'bank.csv', `Account,Posted Date,Check,Description,Debit,Credit,Balance\n1234,${short},,"TRADER, JOE #55",45.10,,"1,000.00"\n1234,${short},,PAYROLL MADE UP CO,,"2,000.00","3,000.00"\n`)
  const rows = page.locator('.txn-list.review li')
  await expect(rows).toHaveCount(2)
  await expect(rows.nth(0)).toContainText('$45.10')
  await expect(rows.nth(1)).toContainText('+$2,000.00')
  await page.getByRole('button', { name: 'Import 2 transactions' }).click()
  await expect.poll(async () => (await saved(app)).txns.slice(-2).map((t) => [t.date, t.kind, t.amount]).sort()).toEqual([
    [thisMonth(), 'expense', 45.1],
    [thisMonth(), 'income', 2000],
  ])
})

situation('B53', 'Ann already added dinner: adding it again points at the one that is there', 'both', async ({ page, app }) => {
  await app.budget(book({ txns: [txn(thisMonth(), 62.4, "Luigi's", 's-gro', { who: 'Ann' })] }))
  await openMonth(page)
  await addButton(page).click()
  const box = dialog(page)
  await box.getByPlaceholder('$0.00').fill('62.40')
  await expect(box).toContainText(/already .*Luigi's.*Ann/i)
  // It can still be another one.
  await box.getByPlaceholder(/What was it/).fill('Birthday present')
  await box.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(list(page)).toContainText('Birthday present')
})

situation('B54', 'Type "cor" and pick Corner Market, with its category, from what was bought before', 'both', async ({ page, app }) => {
  await app.budget(book())
  await openMonth(page)
  await addButton(page).click()
  const box = dialog(page)
  await box.getByPlaceholder('$0.00').fill('12')
  await box.getByPlaceholder(/What was it/).pressSequentially('cor')
  await box.getByRole('listbox').getByRole('option', { name: /Corner Market/ }).click()
  await expect(box.getByPlaceholder(/What was it/)).toHaveValue('Corner Market')
  await expect(box.locator('select').first()).toHaveValue('s-gro')
  await box.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(line(page, 'Everyday spending', 'Groceries')).toContainText('$12.00 / $600.00')
})

situation('B55', 'In the store: right after adding it, see what is left for groceries', 'both', async ({ page, app }) => {
  await app.budget(book())
  await openMonth(page)
  await add(page, '84.37', 'Costco', 'Groceries')
  await expect(toast(page)).toContainText('$515.63 left')
  await add(page, '530', 'Party', 'Groceries')
  await expect(toast(page).last()).toContainText('$14.37 over')
})

situation('B56', 'A year typed as 0027 is refused, and one a year off says where it went', 'computer', async ({ page, app }) => {
  await app.budget(book())
  await openMonth(page)
  await addButton(page).click()
  const box = dialog(page)
  await box.getByPlaceholder('$0.00').fill('20')
  await box.getByLabel('Date').fill('0027-01-05')
  await box.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(box).toBeVisible()
  expect((await saved(app)).txns).toHaveLength(5)
  const next = `${Number(day().slice(0, 4)) + 1}${day().slice(4).replace('02-29', '02-28')}`
  await box.getByLabel('Date').fill(next)
  await box.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(toast(page)).toContainText(monthName(next.slice(0, 7)))
})

situation('B57', 'The bills come to more than the pay: Month says so in words', 'both', async ({ page, app }) => {
  await app.budget(book({ categories: [{ id: 'f-home', name: 'Mortgage', kind: 'fixed', amount: 6000 }] }))
  await openMonth(page)
  // 5,000 came in; 6,060 of bills, 920 a month for everyday things and 500 of tithing.
  await expect(page.getByRole('main')).toContainText(/\$2,480\.00 more than/)
})

situation('B58', 'Eight lines from the same store need a category: pick it once and the rest can follow', 'both', async ({ page, app }) => {
  const lines = Array.from({ length: 8 }, (_, i) => txn(thisMonth(), 10 + i, `KROGER #${100 + i} SPRINGFIELD`, undefined, { source: 'import' }))
  await app.budget(book({ txns: [...lines, txn(thisMonth(), 30, 'SHELL OIL 5522', undefined, { source: 'import' })] }))
  await openMonth(page)
  const need = card(page, /needs? a category/)
  await expect(need.getByRole('listitem')).toHaveCount(9)
  await need.getByRole('listitem').filter({ hasText: 'KROGER' }).first().getByRole('combobox').selectOption({ label: 'Groceries' })
  await page.getByRole('button', { name: /other 7/ }).click()
  await expect(need.getByRole('listitem')).toHaveCount(1)
  await expect(line(page, 'Everyday spending', 'Groceries')).toContainText('$108.00 / $600.00')
  await expect.poll(async () => (await saved(app)).txns.filter((t) => t.categoryId === 's-gro' && String(t.description).startsWith('KROGER')).length).toBe(8)
})

situation('B59', "New Year: December's pay pays for January, and both years are in History", 'both', async ({ page, app }) => {
  const y = Number(day().slice(0, 4)) + 1
  await page.clock.install({ time: new Date(`${y}-01-02T09:00:00`) })
  const b = book()
  await app.budget({ ...b, settings: { ...b.settings, startMonth: `${y - 1}-11` }, txns: [pay(`${y - 1}-12-15`, 4000), txn(`${y - 1}-12-20`, 75, 'Gifts', 's-gro'), txn(`${y}-01-01`, 30, 'Brunch', 's-gro')] })
  await openMonth(page)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`January ${y}`)
  await expect(stat(page, /^Income/)).toHaveText('$4,000.00')
  await page.goto('/budget/history')
  const groceries = page.getByRole('row').filter({ hasText: 'Groceries' })
  await expect(groceries).toContainText('$30')
  await page.getByLabel('Year').selectOption(String(y - 1))
  await expect(groceries).toContainText('$75')
})

situation('B60', 'Closed the month too early: add what was missing, and closing again has the right numbers', 'both', async ({ page, app }) => {
  await app.budget(book())
  await page.goto(`/budget/close?m=${month(-1)}`)
  const needed = async () => dollars(await stat(page, 'Cash banks need').textContent())
  const before = await needed()
  await page.getByLabel(/^Checking/).fill('9000')
  await page.getByRole('button', { name: /^Close / }).click()
  await page.goto(`/budget/month?m=${month(-1)}`)
  await add(page, '100', 'Forgotten receipt', 'Groceries')
  await page.locator('.closed-note').getByRole('link', { name: 'Month end' }).click()
  await expect.poll(needed).toBeCloseTo(before - 100, 2)
  await expect(page.getByLabel(/^Checking/)).toHaveValue('9000')
  await page.getByRole('button', { name: 'Update close' }).click()
  await expect(toast(page)).toContainText('Saved')
  expect((await saved(app)).closes).toHaveLength(1)
})

situation('B61', 'Back from an old backup: splits, moves, the order and the closes all return', 'computer', async ({ page, app }) => {
  const half = { batchId: 'split-made-up' }
  await app.budget(book({ txns: [{ ...txn(thisMonth(), 80, 'Costco', 's-gro'), ...half }, { ...txn(thisMonth(), 40, 'Costco', 's-fuel'), ...half }], closes: [{ month: month(-1), closedAt: `${day(-1)}T12:00:00.000Z`, balances: { 'a-chk': 9000 }, cardsOwed: 120 }] }))
  await app.send('post', '/budget/moves', { id: 'move-1', date: thisMonth(), amount: 200, from: 'b-gen', to: 'b-vac', note: 'For the trip' })
  await app.send('put', '/budget/categories/order', { ids: ['s-fuel', 's-gro'] })
  const before = await app.send('get', '/budget/export')
  await page.goto('/budget/setup')
  const file = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download backup' }).click()
  const path = await (await file).path()
  app.clear()
  await page.goto('/budget/setup')
  await page.locator('input[type=file]').setInputFiles({ name: 'budget-backup.json', mimeType: 'application/json', buffer: readFileSync(path) })
  await page.getByRole('alertdialog').getByRole('button', { name: 'Replace' }).click()
  await expect(toast(page)).toContainText('Done')
  expect(await app.send('get', '/budget/export')).toEqual(before)
})

situation('B62', 'Ann closes last month while Will is adding a late purchase to it: both are kept, and Will is told', 'both', async ({ page, ann, app }) => {
  await app.budget(book())
  await Promise.all([page.goto(`/budget/month?m=${month(-1)}`), ann.goto(`/budget/close?m=${month(-1)}`)])
  await addButton(page).click()
  await dialog(page).getByPlaceholder('$0.00').fill('31')
  await dialog(page).getByPlaceholder(/What was it/).fill('Late one')
  await ann.getByRole('button', { name: /^Close / }).click()
  await expect.poll(async () => (await saved(app)).closes.length).toBe(1)
  await dialog(page).getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.locator('.closed-note')).toBeVisible()
  const { txns, closes } = await saved(app)
  expect([txns.some((t) => t.description === 'Late one'), closes.length]).toEqual([true, 1])
})

situation('B63', 'Adding Groceries a second time in Setup: it says there already is one', 'both', async ({ page, app }) => {
  await app.budget(book())
  await page.goto('/budget/setup')
  const everyday = card(page, 'Everyday spending')
  await everyday.getByRole('button', { name: '+ Add' }).click()
  await everyday.getByLabel('Name').last().fill('groceries')
  await expect(everyday).toContainText(/already.*Groceries/i)
})

situation('B64', 'Amounts the way people type them: 12.5, .5, 1,234 and $ 12', 'both', async ({ page, app }) => {
  await app.budget(book())
  await openMonth(page)
  for (const [typed, shown] of [['12.5', '$12.50'], ['.5', '$0.50'], ['1,234', '$1,234.00'], ['$ 12', '$12.00']]) {
    await add(page, typed, `Typed ${typed}`, 'General')
    await expect(list(page).getByRole('listitem').filter({ hasText: `Typed ${typed}` })).toContainText(shown)
  }
})

situation('B65', 'The internet bill came to $64.12 instead of $60: the row says so, and the difference comes out of General', 'both', async ({ page, app }) => {
  await app.budget(book())
  await openMonth(page)
  const general = async () => dollars(await line(page, 'Savings banks this month', 'General').getByRole('cell').last().textContent())
  const before = await general()
  await add(page, '64.12', 'Internet bill', 'Internet')
  await expect(line(page, 'Fixed bills', 'Internet')).toContainText('$64.12')
  await expect(line(page, 'Fixed bills', 'Internet')).toContainText(/[−-]\$4\.12/)
  await expect.poll(general).toBeCloseTo(before - 4.12, 2)
})

situation('B66', 'What did Ann spend this month?', 'both', async ({ page, app }) => {
  await app.budget(book({ txns: [txn(thisMonth(), 20, 'Yarn', 'b-gen', { who: 'Ann' }), txn(thisMonth(), 30, 'Lunch', 's-gro', { who: 'Ann' }), txn(thisMonth(), 100, 'Tools', 'b-gen', { who: 'Will' })] }))
  await page.goto('/budget/transactions')
  await page.getByLabel('Who').selectOption('Ann')
  await page.getByLabel('When').selectOption({ label: monthName(month()) })
  await expect(page.locator('.found')).toContainText('2 transactions · $50.00 spent')
})

situation('B67', 'Two days later it turns out to be the wrong account: the import is still there to take back', 'both', async ({ page, app }) => {
  await app.budget(book())
  const line = (amount: number, description: string) => ({ ...txn(thisMonth(), amount, description, undefined, { source: 'import' }), batchId: 'made-up-file' })
  await app.send('post', '/budget/txns', { txns: [line(54.2, 'SOMEONE ELSES STORE'), line(20, 'AND ANOTHER')] })
  await page.goto('/budget/import')
  const last = card(page, 'Last imports')
  await expect(last.getByRole('listitem')).toHaveText(/2 transactions.*\$74\.20 spent.*by Will/)
  await last.getByRole('button', { name: 'Take back' }).click()
  await expect(last).toHaveCount(0)
  await expect.poll(async () => (await saved(app)).txns.length).toBe(5)
  await toast(page).getByRole('button', { name: 'Undo' }).click()
  await expect(last).toBeVisible()
  expect((await saved(app)).txns).toHaveLength(7)
})

situation('B68', 'Three receipts in a row on the phone: the message about the last one is never in the way', 'phone', async ({ page, app }) => {
  await app.budget(book())
  await openMonth(page)
  for (const amount of ['10', '20', '30']) {
    await addButton(page).click({ timeout: 1000 })
    const box = dialog(page)
    await box.getByPlaceholder('$0.00').fill(amount)
    await box.getByPlaceholder(/What was it/).fill('Costco')
    await box.locator('select').first().selectOption({ label: 'Groceries' })
    await box.getByRole('button', { name: 'Add', exact: true }).click({ timeout: 1000 })
    await expect(box).toHaveCount(0)
    await expect(toast(page)).toContainText('left')
  }
  await expect(line(page, 'Everyday spending', 'Groceries')).toContainText('$60.00 / $600.00')
})

// ---------- third round ----------

situation('B69', 'The Costco split was off by ten dollars: put it right in one window', 'both', async ({ page, app }) => {
  const parts = { batchId: 'split-made-up' }
  await app.budget(book({ txns: [txn(thisMonth(), 90, 'Costco', 's-gro', parts), txn(thisMonth(), 30, 'Costco', 'b-gen', parts)] }))
  await openMonth(page)
  await list(page).getByRole('listitem').filter({ hasText: '$30.00' }).getByRole('button', { name: /Costco/ }).click()
  const box = dialog(page, 'Edit transaction')
  // It shows the whole purchase, the way the receipt does.
  await expect(box.getByLabel('Amount', { exact: true })).toHaveValue('120')
  await expect(box.getByLabel('Amount 1')).toHaveValue('90')
  await box.getByLabel('Amount 1').fill('80')
  await box.getByLabel('Amount 2').fill('')
  await expect(box.getByLabel('Amount 2')).toHaveValue('40')
  await box.getByRole('button', { name: 'Save' }).click()
  await expect(line(page, 'Everyday spending', 'Groceries')).toContainText('$80.00 / $600.00')
  await expect(line(page, 'Savings banks this month', 'General')).toContainText('$40.00')
  await expect.poll(async () => (await saved(app)).txns.filter((t) => t.description === 'Costco').map((t) => t.amount).sort()).toEqual([40, 80])
})

situation('B70', 'It was not two things after all: make a split purchase one again', 'both', async ({ page, app }) => {
  const parts = { batchId: 'split-made-up' }
  await app.budget(book({ txns: [txn(thisMonth(), 90, 'Costco', 's-gro', parts), txn(thisMonth(), 30, 'Costco', 'b-gen', parts)] }))
  await openMonth(page)
  await list(page).getByRole('listitem').filter({ hasText: '$90.00' }).getByRole('button', { name: /Costco/ }).click()
  const box = dialog(page, 'Edit transaction')
  await box.getByRole('button', { name: "Don't split" }).click()
  await expect(box.getByLabel('Category')).toHaveValue('s-gro')
  await box.getByRole('button', { name: 'Save' }).click()
  await expect(line(page, 'Everyday spending', 'Groceries')).toContainText('$120.00 / $600.00')
  await expect.poll(async () => (await saved(app)).txns.filter((t) => t.description === 'Costco').map((t) => t.amount)).toEqual([120])
})

situation('B71', 'Vacation is over full: see by how much, and move that to General', 'both', async ({ page, app }) => {
  // 5,000 in, 2,980 planned: 2,020 to divide. Vacation gets half, 1,010 a month, and is full at 3,000 in the third month.
  await app.budget(book({ txns: [txn(`${month(-2)}-03`, 1, 'Gum', 's-gro'), txn(`${month(-1)}-03`, 1, 'Gum', 's-gro'), txn(thisMonth(), 1, 'Gum', 's-gro')] }))
  await page.goto('/budget/banks')
  await expect(card(page, 'Savings banks')).toContainText('101% full')
  await page.getByRole('button', { name: 'Move money' }).click()
  const box = page.getByRole('dialog', { name: 'Move money' })
  await box.getByLabel('From').selectOption({ label: 'Vacation' })
  await expect(box).toContainText('$3,030.00')
  await box.getByLabel('To', { exact: true }).selectOption({ label: 'General' })
  await box.getByLabel('Amount').fill('30')
  await box.getByRole('button', { name: 'Move', exact: true }).click()
  await expect(card(page, 'Savings banks')).toContainText('100% full')
  await page.getByRole('link', { name: 'Vacation' }).click()
  await expect(page.getByRole('main')).toContainText('$3,000.00')
})

situation('B72', 'Both pick a category for the same purchase at the same moment: both end up seeing the same one', 'computer', async ({ page, ann, app }) => {
  await app.budget(book({ txns: [txn(thisMonth(), 42, 'Mystery shop')] }))
  await Promise.all([openMonth(page), openMonth(ann)])
  const pick = (p: Page) => list(p).getByRole('listitem').filter({ hasText: 'Mystery shop' }).getByRole('combobox')
  await Promise.all([pick(page).selectOption({ label: 'Fuel' }), pick(ann).selectOption({ label: 'Groceries' })])
  await page.waitForTimeout(500)
  await Promise.all([comeBack(page), comeBack(ann)])
  const now = (await saved(app)).txns.find((t) => t.description === 'Mystery shop')!.categoryId as string
  for (const p of [page, ann]) await expect(pick(p)).toHaveValue(now)
})

situation('B73', 'Ann removes Fuel in Setup while Will is adding gas to it: the purchase is kept', 'both', async ({ page, ann, app }) => {
  await app.budget(book())
  await Promise.all([openMonth(page), ann.goto('/budget/setup')])
  await addButton(page).click()
  await dialog(page).getByPlaceholder('$0.00').fill('38')
  await dialog(page).getByPlaceholder(/What was it/).fill('Shell')
  await dialog(page).locator('select').first().selectOption({ label: 'Fuel' })
  await card(ann, 'Everyday spending').getByRole('button', { name: 'Remove Fuel' }).click()
  await expect(ann.locator('.sync')).toHaveText('Saved')
  await dialog(page).getByRole('button', { name: 'Add', exact: true }).click()
  await expect(list(page)).toContainText('Shell')
  await page.reload()
  await expect(list(page)).toContainText('Shell')
  await expect(line(page, 'Everyday spending', 'Fuel')).toContainText('$38.00')
})

situation('B74', 'A whole year from the card in one file: 700 lines', 'computer', async ({ page, app }) => {
  await app.budget(book())
  const rows = Array.from({ length: 700 }, (_, i) => `${us(day(-1 - (i % 360)))},SHOP ${String(i).padStart(4, '0')},-${(i % 90) + 1}.${String(i % 100).padStart(2, '0')}`)
  await page.goto('/budget/import')
  await csv(page, 'year.csv', `Date,Description,Amount\n${rows.join('\n')}\n`)
  await page.getByRole('button', { name: /^Import 700/ }).click()
  await expect(page.getByText(/Imported 700 transactions/)).toBeVisible({ timeout: 15_000 })
  const n = () => Number(app.sql("SELECT count(*) AS n FROM budget_txns WHERE deleted_at IS NULL AND description LIKE 'SHOP %'")[0].n)
  await expect.poll(n).toBe(700)
  // And back out again.
  await page.getByRole('button', { name: 'Undo' }).first().click()
  await expect.poll(n, { timeout: 15_000 }).toBe(0)
})

situation('B75', 'The bank gives an Excel file instead of a CSV', 'computer', async ({ page, app }) => {
  await app.budget(book())
  const book1 = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(book1, XLSX.utils.aoa_to_sheet([['Date', 'Description', 'Amount'], [us(day(-3)), 'CORNER MARKET', -23.5], [us(day(-2)), 'SHELL', -41]]), 'Activity')
  await page.goto('/budget/import')
  await page.locator('input[type=file][accept*=csv]').setInputFiles({ name: 'activity.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: XLSX.write(book1, { type: 'buffer', bookType: 'xlsx' }) as Buffer })
  await page.getByRole('button', { name: /^Import 2/ }).click()
  await expect(page.getByText(/Imported 2 transactions/)).toBeVisible()
  await expect.poll(async () => (await saved(app)).txns.filter((t) => /CORNER|SHELL/.test(t.description as string)).map((t) => t.amount).sort()).toEqual([23.5, 41])
})

situation('B76', 'A file that is not a bank download at all: it says so', 'both', async ({ page, app }) => {
  await app.budget(book())
  await page.goto('/budget/import')
  for (const [name, text] of [['notes.csv', 'Dear Will,\nthanks for the lovely evening.\n'], ['empty.csv', '']] as const) {
    await csv(page, name, text)
    await expect(page.getByRole('main'), name).toContainText(/couldn't|can't|nothing|no transactions|choose which column|which column/i)
    await expect(page.getByRole('button', { name: /^Import [1-9]/ }), name).toHaveCount(0)
  }
})

situation('B77', 'Bought before the budget began: it is kept, and the app says it does not count', 'both', async ({ page, app }) => {
  await app.budget(book())
  await openMonth(page)
  await addButton(page).click()
  await dialog(page).getByPlaceholder('$0.00').fill('75')
  await dialog(page).getByPlaceholder(/What was it/).fill('Old receipt')
  await dialog(page).getByLabel('Date').fill(`${month(-6)}-10`)
  await dialog(page).getByRole('button', { name: 'Add', exact: true }).click()
  await expect(toast(page)).toContainText(monthName(month(-6)))
  await page.goto('/budget/transactions')
  await expect(page.getByRole('main')).toContainText('Old receipt')
})

situation('B78', 'Month end: an account below zero, and 12,345.67 with a comma', 'both', async ({ page, app }) => {
  await app.budget(book())
  await page.goto('/budget/close')
  await page.getByLabel(/Checking/).fill('-50.25')
  await page.getByLabel(/Savings account/).fill('12,345.67')
  await expect(page.locator('.stat', { hasText: 'Cash after cards' })).toContainText('$12,295.42')
  await page.getByRole('button', { name: /^Close / }).click()
  await expect(page.getByText(/Closed \d+\/\d+\/\d+/)).toBeVisible()
  await page.reload()
  await expect(page.getByLabel(/Checking/)).toHaveValue('-50.25')
  await expect(page.getByLabel(/Savings account/)).toHaveValue('12345.67')
})

situation('B79', 'A name with quotes, a comma and an emoji comes out of the download the way it went in', 'computer', async ({ page, app }) => {
  const name = 'Joe\'s "Best" Diner, Inc. 🍔'
  await app.budget(book({ txns: [txn(thisMonth(), 12.5, name, 's-gro')] }))
  await page.goto('/budget/transactions')
  await expect(page.getByRole('main')).toContainText(name)
  const coming = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download' }).click()
  const parts: Buffer[] = []
  for await (const part of await (await coming).createReadStream()) parts.push(part as Buffer)
  const sheet = XLSX.read(Buffer.concat(parts), { type: 'buffer' })
  expect(XLSX.utils.sheet_to_json<string[]>(sheet.Sheets[sheet.SheetNames[0]], { header: 1 }).flat()).toContain(name)
})

situation('B80', 'Hands on the keyboard: amount, Tab, name, Enter, and the purchase is in', 'computer', async ({ page, app }) => {
  await app.budget(book())
  await openMonth(page)
  await addButton(page).click()
  await page.keyboard.type('18.20')
  await page.keyboard.press('Tab')
  await page.keyboard.type('Bakery')
  await page.keyboard.press('Enter')
  await expect(dialog(page)).toHaveCount(0)
  await expect(list(page)).toContainText('Bakery')
  await expect.poll(async () => (await saved(app)).txns.find((t) => t.description === 'Bakery')?.amount).toBe(18.2)
})

situation('B81', 'Ann puts back an old backup while Will has Month open: Will sees the old numbers', 'computer', async ({ page, app }) => {
  await app.budget(book({ txns: [txn(thisMonth(), 10, 'New one', 's-gro')] }))
  await openMonth(page)
  await expect(list(page)).toContainText('New one')
  await app.budget(book({ txns: [txn(thisMonth(), 20, 'Old one', 's-gro')] }))
  await comeBack(page)
  await expect(list(page)).toContainText('Old one')
  await expect(list(page)).not.toContainText('New one')
  await expect(line(page, 'Everyday spending', 'Groceries')).toContainText('$20.00 / $600.00')
})

situation('B82', 'Took Will out of the names in Setup by mistake: what he bought still says so', 'computer', async ({ page, app }) => {
  await app.budget(book({ members: ['Ann'], txns: [txn(thisMonth(), 33, 'Hardware store', 'b-gen', { who: 'Will' })] }))
  await openMonth(page)
  await expect(list(page).getByRole('listitem').filter({ hasText: 'Hardware store' })).toContainText('Will')
  await list(page).getByRole('button', { name: /Hardware store/ }).click()
  await expect(dialog(page, 'Edit transaction').getByLabel('Who')).toHaveValue('Will')
})

situation('B83', 'Ann corrects an amount while Will picks its category: both are kept', 'both', async ({ page, ann, app }) => {
  await app.budget(book({ txns: [txn(thisMonth(), 42, 'Corner shop')] }))
  await Promise.all([openMonth(page), openMonth(ann)])
  await list(ann).getByRole('button', { name: /Corner shop/ }).click()
  await dialog(ann, 'Edit transaction').getByLabel('Amount', { exact: true }).fill('24')
  await list(page).getByRole('listitem').filter({ hasText: 'Corner shop' }).getByRole('combobox').selectOption({ label: 'Groceries' })
  await expect.poll(async () => (await saved(app)).txns.find((t) => t.description === 'Corner shop')?.categoryId).toBe('s-gro')
  await dialog(ann, 'Edit transaction').getByRole('button', { name: 'Save' }).click()
  await expect.poll(async () => (await saved(app)).txns.find((t) => t.description === 'Corner shop')).toMatchObject({ amount: 24, categoryId: 's-gro' })
})

situation('B84', 'Found half of a split purchase on Transactions: it opens as a whole, add a third category, then delete it all and Undo', 'both', async ({ page, app }) => {
  const parts = { batchId: 'split-made-up' }
  await app.budget(book({ txns: [txn(thisMonth(), 90, 'Costco', 's-gro', parts), txn(thisMonth(), 30, 'Costco', 'b-gen', parts)] }))
  const costco = async () => (await saved(app)).txns.filter((t) => t.description === 'Costco').map((t) => [t.amount, t.categoryId])
  await page.goto('/budget/transactions?q=30')
  await page.getByRole('listitem').getByRole('button', { name: /Costco/ }).click()
  const box = dialog(page, 'Edit transaction')
  await expect(box.getByLabel('Amount', { exact: true })).toHaveValue('120')
  await box.getByLabel('Amount 2').fill('10')
  await box.getByRole('button', { name: '+ Another category' }).click()
  await box.getByLabel('Category 3').selectOption({ label: 'Fuel' })
  await expect(box.getByLabel('Amount 3')).toHaveValue('20')
  await box.getByRole('button', { name: 'Save' }).click()
  await expect.poll(costco).toEqual([[90, 's-gro'], [10, 'b-gen'], [20, 's-fuel']])
  await page.goto('/budget/transactions?q=costco')
  await expect(page.getByRole('listitem')).toHaveCount(3)
  // The × of one line deletes that part, and says so.
  await page.getByRole('listitem').filter({ hasText: '$10.00' }).getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'deleted' })).toContainText('$10.00 of “Costco” deleted')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect.poll(costco).toHaveLength(3)
  // Delete in its window deletes the purchase.
  await page.getByRole('listitem').first().getByRole('button', { name: /Costco/ }).click()
  await box.getByRole('button', { name: 'Delete' }).click()
  await expect.poll(costco).toEqual([])
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect.poll(costco).toHaveLength(3)
})

situation('B85', 'A purchase added before the list had loaded, while the signal goes away: it is in the list, and saved later', 'both', async ({ page, app }) => {
  await app.budget(book({ txns: [txn(thisMonth(), 20, 'Bakery', 's-gro')] }))
  let arrive = () => {}
  const slow = new Promise<void>((ok) => (arrive = ok))
  await page.route('**/api/budget/txns**', async (r) => {
    if (r.request().method() !== 'GET') return r.abort()
    const list = await r.fetch()
    await slow
    await r.fulfill({ response: list })
  })
  await openMonth(page)
  await expect(list(page)).toContainText('Loading')
  await add(page, '12.34', 'Market', 'Groceries')
  await expect(line(page, 'Everyday spending', 'Groceries')).toContainText('$32.34 / $600.00')
  arrive()
  await expect(list(page)).toContainText('Bakery')
  await expect(list(page)).toContainText('Market')
  await page.unroute('**/api/budget/txns**')
  await expect.poll(async () => (await saved(app)).txns.some((t) => t.description === 'Market'), { timeout: 15_000 }).toBe(true)
  await expect(list(page)).toContainText('Market')
})

situation('B86', 'Looking at last month in a dead spot: it shows by itself once there is a signal again', 'both', async ({ page, app }) => {
  await app.budget(book({ txns: [txn(day(-31), 20, 'Bakery', 's-gro')] }))
  await openMonth(page)
  await page.route('**/api/**', (r) => r.abort())
  await page.getByRole('button', { name: 'Previous month' }).click()
  await expect(list(page)).toContainText('Loading')
  await page.unroute('**/api/**')
  await expect(list(page)).toContainText('Bakery', { timeout: 15_000 })
})
