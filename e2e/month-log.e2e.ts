import { test, expect, type Locator, type Page } from '@playwright/test'
import { loadBudget } from './helpers'

// Fixture (e2e/fixtures/month.json): everyday spending Electric 100, Gas 150, Water 50 and Groceries 500,
// with nothing spent yet, so the Month page opens on the current month.

test.beforeEach(async ({ request }) => {
  await loadBudget(request, 'month')
})

const everyday = (page: Page) => page.locator('section.card').filter({ has: page.getByRole('heading', { name: 'Everyday spending' }) })
const row = (page: Page, name: string) => everyday(page).getByRole('row').filter({ hasText: name })
const transactions = (page: Page) => page.locator('section.card').filter({ has: page.getByRole('heading', { name: /^Transactions/ }) })
/** Tap on a phone, click on a computer. */
const press = (target: Locator, isMobile: boolean) => (isMobile ? target.tap() : target.click())

test('Electric, Gas and Water each have a Log button, and other lines do not', async ({ page, isMobile }) => {
  await page.goto('/budget/month')
  await expect(everyday(page)).toBeVisible()
  for (const name of ['Electric', 'Gas', 'Water']) {
    await expect(row(page, name).getByRole('button', { name: `Log ${name}`, exact: true })).toBeVisible()
  }
  await expect(row(page, 'Groceries').getByRole('button')).toHaveCount(0)
  await expect(everyday(page).getByRole('button', { name: /^Log / })).toHaveCount(3)

  // On a computer the button sits in the empty middle of the row, between the bar and the amount.
  // On a phone there's no room there, so it sits right under the amount.
  const electric = row(page, 'Electric')
  const button = (await electric.getByRole('button', { name: 'Log Electric' }).boundingBox())!
  const bar = (await electric.locator('.meter').boundingBox())!
  const amount = (await electric.locator('.figure').boundingBox())!
  const line = (await electric.boundingBox())!
  if (isMobile) {
    expect(button.y).toBeGreaterThanOrEqual(amount.y + amount.height - 1)
    expect(button.x + button.width).toBeCloseTo(amount.x + amount.width, -1)
  } else {
    expect(button.x).toBeGreaterThan(bar.x + bar.width)
    expect(button.x + button.width).toBeLessThan(amount.x)
    expect(button.y).toBeGreaterThanOrEqual(line.y)
    expect(button.y + button.height).toBeLessThanOrEqual(line.y + line.height)
  }
})

test('Log adds the number to that line at once, and it is saved', async ({ page, isMobile }) => {
  await page.goto('/budget/month')
  const electric = row(page, 'Electric')
  await expect(electric).toContainText('$0.00 / $100.00')

  await press(electric.getByRole('button', { name: 'Log Electric' }), isMobile)
  const amount = page.getByRole('textbox', { name: 'Amount for Electric' })
  await expect(amount).toBeFocused()
  const add = page.getByRole('button', { name: 'Add', exact: true })
  await expect(add).toBeDisabled()
  await amount.fill('84.12')
  await press(add, isMobile)

  await expect(amount).toHaveCount(0)
  await expect(electric).toContainText('$84.12 / $100.00')
  await expect(electric).toContainText('$15.88')
  await expect(transactions(page).getByText('Electric bill')).toBeVisible()
  await expect(row(page, 'Gas')).toContainText('$0.00 / $150.00')
  await expect(row(page, 'Water')).toContainText('$0.00 / $50.00')

  // Logging again adds to it rather than replacing it; Enter works as well as Add.
  await press(electric.getByRole('button', { name: 'Log Electric' }), isMobile)
  await amount.fill('10')
  await amount.press('Enter')
  await expect(amount).toHaveCount(0)
  await expect(electric).toContainText('$94.12 / $100.00')

  // It was saved: still there after a reload.
  await expect(page.locator('.sync')).toHaveText('Saved')
  await page.reload()
  await expect(row(page, 'Electric')).toContainText('$94.12 / $100.00')
  await expect(transactions(page).getByText('Electric bill')).toHaveCount(2)
})

test('The figure goes up right away, before the server has answered', async ({ page, isMobile }) => {
  await page.goto('/budget/month')
  const electric = row(page, 'Electric')
  await expect(electric).toContainText('$0.00 / $100.00')

  // Hold the save for a few seconds, like a slow phone connection.
  let release!: () => void
  const held = new Promise<void>((r) => (release = r))
  await page.route('**/api/budget/txns', async (route) => {
    await held
    await route.continue()
  })

  await press(electric.getByRole('button', { name: 'Log Electric' }), isMobile)
  await page.getByRole('textbox', { name: 'Amount for Electric' }).fill('40')
  await press(page.getByRole('button', { name: 'Add', exact: true }), isMobile)
  await expect(electric).toContainText('$40.00 / $100.00', { timeout: 1500 })
  await expect(page.locator('.sync')).toHaveText('Saving…')

  release()
  await expect(page.locator('.sync')).toHaveText('Saved')
  await expect(electric).toContainText('$40.00 / $100.00')
  await page.unroute('**/api/budget/txns')
})

test('The Log box can be closed without adding anything', async ({ page, isMobile }) => {
  await page.goto('/budget/month')
  const water = row(page, 'Water')
  const log = water.getByRole('button', { name: 'Log Water' })
  const amount = page.getByRole('textbox', { name: 'Amount for Water' })

  // Escape
  await press(log, isMobile)
  await amount.fill('20')
  await amount.press('Escape')
  await expect(amount).toHaveCount(0)

  // ×
  await press(log, isMobile)
  await amount.fill('20')
  await press(page.getByRole('button', { name: 'Cancel', exact: true }), isMobile)
  await expect(amount).toHaveCount(0)

  // Tapping somewhere else while it's still empty
  await press(log, isMobile)
  await expect(amount).toBeFocused()
  await press(page.getByRole('heading', { name: 'Everyday spending' }), isMobile)
  await expect(amount).toHaveCount(0)

  await expect(water).toContainText('$0.00 / $50.00')
  await expect(page.getByText('Water bill')).toHaveCount(0)
})

test('A typed amount is kept when tapping somewhere else, and only one Log box is open at a time', async ({ page, isMobile }) => {
  await page.goto('/budget/month')
  const gas = row(page, 'Gas')
  const gasAmount = page.getByRole('textbox', { name: 'Amount for Gas' })

  await press(gas.getByRole('button', { name: 'Log Gas' }), isMobile)
  await gasAmount.fill('61.40')
  await press(page.getByRole('heading', { name: 'Everyday spending' }), isMobile)
  await expect(gasAmount).toHaveValue('61.40')
  await press(page.getByRole('button', { name: 'Add', exact: true }), isMobile)
  await expect(gas).toContainText('$61.40 / $150.00')

  // Opening Water's box closes Electric's.
  await press(row(page, 'Electric').getByRole('button', { name: 'Log Electric' }), isMobile)
  await expect(page.getByRole('textbox', { name: 'Amount for Electric' })).toBeFocused()
  await press(row(page, 'Water').getByRole('button', { name: 'Log Water' }), isMobile)
  await expect(page.getByRole('textbox', { name: 'Amount for Water' })).toBeFocused()
  await expect(page.getByRole('textbox', { name: 'Amount for Electric' })).toHaveCount(0)
})

test('Nothing on the Month page is wider than the screen, with or without a Log box open', async ({ page, isMobile }) => {
  await page.goto('/budget/month')
  await expect(everyday(page)).toBeVisible()
  const fitsInCard = (sel: string) =>
    everyday(page).evaluate((card, sel) => {
      const cs = getComputedStyle(card)
      const r = card.getBoundingClientRect()
      const inner = { left: r.left + parseFloat(cs.paddingLeft), right: r.right - parseFloat(cs.paddingRight) }
      return [...card.querySelectorAll(sel)].every((el) => {
        const b = el.getBoundingClientRect()
        return b.left >= inner.left - 0.5 && b.right <= inner.right + 0.5
      })
    }, sel)

  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
  expect(await fitsInCard('table')).toBe(true)

  await press(row(page, 'Electric').getByRole('button', { name: 'Log Electric' }), isMobile)
  await expect(page.getByRole('textbox', { name: 'Amount for Electric' })).toBeVisible()
  expect(await fitsInCard('.log-form')).toBe(true)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
})
