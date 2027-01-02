import { test, expect, loadBudget, type Page } from './app'

// Fixture: e2e/fixtures/month.json, see month-log.e2e.ts.
test.beforeEach(async ({ page, request }) => {
  await loadBudget(request, 'month')
  await page.goto('/budget/month?add=1')
})

const dialog = (page: Page) => page.getByRole('dialog', { name: 'Add transaction' })

test('a sum in Add transaction shows its answer, and the total is saved', async ({ page, isMobile }) => {
  const box = dialog(page)
  const amount = box.getByRole('textbox', { name: 'Amount', exact: true })
  const add = box.getByRole('button', { name: 'Add', exact: true })
  await amount.pressSequentially('=133+')
  await expect(box.getByText('Not finished')).toBeVisible()
  await expect(add).toBeDisabled()
  await amount.pressSequentially('234')
  await expect(box.getByText('= $367.00')).toBeVisible()
  await box.getByRole('combobox', { name: 'What was it?' }).fill('Two things')
  await expect(amount).toHaveValue('367')
  await amount.fill('12.50x4-10/2')
  await expect(box.getByText('= $45.00')).toBeVisible()
  // Straight from the sum to Add: nothing moves away from under the press.
  await (isMobile ? add.tap() : add.click())
  await expect(box).toHaveCount(0)
  await page.reload()
  await page.getByRole('button', { name: /Two things/ }).first().click()
  await expect(page.getByRole('dialog', { name: 'Edit transaction' }).getByRole('textbox', { name: 'Amount', exact: true })).toHaveValue('45')
})

test('Split and Log take a sum too', async ({ page }) => {
  const box = dialog(page)
  await box.getByRole('textbox', { name: 'Amount', exact: true }).fill('100')
  await box.getByRole('button', { name: 'Split', exact: true }).click()
  await box.getByRole('textbox', { name: 'Amount 1' }).fill('=20+15.5')
  await expect(box.getByText('= $35.50')).toBeVisible()
  await expect(box.getByRole('textbox', { name: 'Amount 2' })).toHaveValue('64.50')

  await page.goto('/budget/month')
  await page.getByRole('button', { name: 'Log Electric' }).click()
  const log = page.getByRole('textbox', { name: 'Amount for Electric' })
  await log.fill('50+34.12')
  await expect(page.getByText('= $84.12')).toBeVisible()
  await log.press('Enter')
  await expect(page.getByRole('row').filter({ hasText: 'Electric' }).first()).toContainText('$84.12 / $100.00')
})

test('@phone buttons type the signs the number keys do not have', async ({ page }) => {
  const box = dialog(page)
  const amount = box.getByRole('textbox', { name: 'Amount', exact: true })
  await amount.fill('133')
  await box.getByRole('button', { name: 'Plus' }).tap()
  await expect(amount).toBeFocused()
  await page.keyboard.type('234')
  await box.getByRole('button', { name: 'Minus' }).tap()
  await page.keyboard.type('7')
  await expect(amount).toHaveValue('133+234-7')
  await expect(box.getByText('= $360.00')).toBeVisible()

  await page.goto('/budget/month')
  await page.getByRole('button', { name: 'Log Electric' }).tap()
  const log = page.getByRole('textbox', { name: 'Amount for Electric' })
  await page.keyboard.type('10')
  await page.getByRole('button', { name: 'Plus' }).tap()
  await page.keyboard.type('5')
  await expect(log).toHaveValue('10+5')
})
