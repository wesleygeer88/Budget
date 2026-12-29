import { test, expect, loadBudget, day, type Page } from './app'
import { book, txn } from './situations/book'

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
const says = (reply: string, more: object = {}) => ({ reply, changes: [], proposals: [], ...more })
const chat = (page: Page) => page.getByRole('complementary', { name: 'Ask Claude' })
const open = (page: Page) => page.getByRole('button', { name: 'Ask Claude', exact: true }).filter({ visible: true }).click()

test('Ask Claude opens on every section, answers, and goes on with the conversation', async ({ page, request }) => {
  await loadBudget(request)
  const asked = await answering(page, (q) => ({ json: says(`You asked: ${q.text}`) }))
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
  await chat(page).getByLabel('Message to Claude').fill('And the ladder?')
  await chat(page).getByLabel('Message to Claude').press('Enter')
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
  const asked = await answering(page, () => (broken ? { status: 502, json: { error: 'Claude is busy. Try again in a minute.' } } : { json: says('In the garage.') }))
  await page.goto('/house')
  await open(page)
  await chat(page).getByLabel('Message to Claude').fill('Where is the saw?')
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
  await chat(page).getByLabel('Message to Claude').press('Escape')
  await expect(chat(page)).toHaveCount(0)
})

test('What Claude changed shows on the page at once, with Undo', async ({ page, app }) => {
  const t = await app.task('Water the plants')
  // The stand-in makes the change the way the server does, and says what undoes it.
  const asked = await answering(page, () => ({ json: says('It is on your list.', { changes: [{ text: 'Added task “Buy seeds”', undo: [{ method: 'POST', path: '/tasks/items/seeds/delete', body: { deletion_id: 'gone-seeds' } }] }] }) }))
  await page.goto('/tasks/inbox')
  await expect(page.getByRole('main')).toContainText(t.content)
  await app.send('post', '/tasks/items', { id: 'seeds', content: 'Buy seeds', position: 99 })
  await open(page)
  await chat(page).getByLabel('Message to Claude').fill('Put buying seeds on my list')
  await chat(page).getByRole('button', { name: 'Send' }).click()
  await expect(chat(page)).toContainText('Added task “Buy seeds”')
  await expect(page.getByRole('main')).toContainText('Buy seeds')
  await chat(page).getByRole('button', { name: 'Undo' }).click()
  await expect(chat(page)).toContainText('(undone)')
  await expect(page.getByRole('main')).not.toContainText('Buy seeds')
  expect((await app.tasks()).tasks.map((x) => x.content)).toEqual(['Water the plants'])
  // Claude hears about it the next time.
  await chat(page).getByLabel('Message to Claude').fill('Thanks')
  await chat(page).getByRole('button', { name: 'Send' }).click()
  await expect.poll(() => asked.length).toBe(2)
  expect(asked[1].history[1].text).toContain('[Added task “Buy seeds”: the person undid this]')
})

test('Deleting waits for a press on the button; No leaves everything as it is', async ({ page, app }) => {
  const t = txn(day(), 61.5, 'Vet visit', 's-gro')
  await app.budget(book({ txns: [t] }))
  const ids = { ids: [t.id] }
  await answering(page, () => ({ json: says('Press Delete if that is the one.', { proposals: [{ text: 'Delete “$61.50 Vet visit (Today)”', button: 'Delete', run: [{ method: 'POST', path: '/budget/txns/delete', body: ids }], undo: [{ method: 'POST', path: '/budget/txns/restore', body: ids }] }] }) }))
  const count = async () => ((await app.send('get', '/budget/search?q=vet')) as { txns: unknown[] }).txns.length
  await page.goto('/budget')
  const ask = async () => {
    await chat(page).getByLabel('Message to Claude').fill('Delete the vet visit')
    await chat(page).getByRole('button', { name: 'Send' }).click()
  }
  await open(page)
  await ask()
  await chat(page).getByRole('button', { name: 'No', exact: true }).click()
  await expect(chat(page)).toContainText('(not done)')
  expect(await count()).toBe(1)
  await ask()
  await chat(page).getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(chat(page).getByRole('button', { name: 'Undo' })).toBeVisible()
  expect(await count()).toBe(0)
  await expect(page.getByRole('main')).not.toContainText('Vet visit')
  await chat(page).getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByRole('main')).toContainText('Vet visit')
  expect(await count()).toBe(1)
})
