import { test, expect, loadBudget, type Page } from './app'

// Ask Claude. Claude itself isn't called in checks: the answers here are made up (what it looks up is checked in
// worker/ask.test.ts).

type Asked = { text: string; history: { role: string; text: string }[]; now: string; zone: string; page: string }
async function answering(page: Page, answer: (q: Asked) => { status?: number; json: object }) {
  const asked: Asked[] = []
  await page.route('**/api/ask', async (route) => {
    const q = route.request().postDataJSON() as Asked
    asked.push(q)
    await route.fulfill(answer(q))
  })
  return asked
}
const chat = (page: Page) => page.getByRole('complementary', { name: 'Ask Claude' })
const open = (page: Page) => page.getByRole('button', { name: 'Ask Claude', exact: true }).filter({ visible: true }).click()

test('Ask Claude opens on every section, answers, and goes on with the conversation', async ({ page, request }) => {
  await loadBudget(request)
  const asked = await answering(page, (q) => ({ json: { reply: `You asked: ${q.text}` } }))
  for (const path of ['/budget', '/tasks/today', '/routines', '/house']) {
    await page.goto(path)
    await open(page)
    await expect(chat(page).getByRole('heading', { name: 'Ask Claude' })).toBeVisible()
    await chat(page).getByRole('button', { name: 'Close Ask Claude' }).click()
    await expect(chat(page)).toHaveCount(0)
  }
  await page.goto('/budget/banks')
  await open(page)
  await chat(page).getByRole('button', { name: 'Where is the drill?' }).click()
  await expect(chat(page)).toContainText('You asked: Where is the drill?')
  await chat(page).getByLabel('Your question').fill('And the ladder?')
  await chat(page).getByLabel('Your question').press('Enter')
  await expect(chat(page)).toContainText('You asked: And the ladder?')
  expect(asked[1].history.map((t) => t.text)).toEqual(['Where is the drill?', 'You asked: Where is the drill?'])
  expect(asked[1]).toMatchObject({ page: '/budget/banks', zone: 'America/New_York', now: expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d$/) })

  // It's still there after a reload, until New conversation.
  await page.reload()
  await open(page)
  await expect(chat(page)).toContainText('You asked: And the ladder?')
  await chat(page).getByRole('button', { name: 'New conversation' }).click()
  await expect(chat(page)).not.toContainText('ladder')
})

test('When Claude has no answer it says why, and Try again asks the same thing', async ({ page }) => {
  let broken = true
  const asked = await answering(page, () => (broken ? { status: 502, json: { error: 'Claude is busy. Try again in a minute.' } } : { json: { reply: 'In the garage.' } }))
  await page.goto('/house')
  await open(page)
  await chat(page).getByLabel('Your question').fill('Where is the saw?')
  await chat(page).getByRole('button', { name: 'Send' }).click()
  await expect(chat(page)).toContainText('Claude is busy')
  broken = false
  await chat(page).getByRole('button', { name: 'Try again' }).click()
  await expect(chat(page)).toContainText('In the garage.')
  await expect(chat(page)).not.toContainText('Claude is busy')
  expect(asked.map((q) => [q.text, q.history.length])).toEqual([['Where is the saw?', 0], ['Where is the saw?', 0]])
})

test('The page next to the chat keeps working on a computer', { tag: '@computer' }, async ({ page, app }) => {
  await app.task('Water the plants')
  await page.goto('/tasks/inbox')
  await open(page)
  await page.getByRole('listitem').filter({ hasText: 'Water the plants' }).locator('.task-main').click()
  await expect(page.getByRole('dialog', { name: 'Task', exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(chat(page)).toBeVisible()
  await page.getByRole('link', { name: 'House' }).click()
  await expect(page).toHaveURL(/\/house/)
  await chat(page).getByLabel('Your question').press('Escape')
  await expect(chat(page)).toHaveCount(0)
})
