import { ANN, comeBack, day, drag, expect, id, situation, WILL, type Locator, type Page } from '../app'

const row = (page: Page | Locator, name: string | RegExp) => page.getByRole('listitem').filter({ hasText: name })
const complete = (page: Page | Locator, name: string) => row(page, name).getByRole('button', { name: 'Complete task' }).first().click()
const toast = (page: Page) => page.getByRole('status')
const undo = (page: Page) => toast(page).getByRole('button', { name: 'Undo' }).last().click()
const detail = (page: Page) => page.getByRole('dialog', { name: 'Task', exact: true })
const heading = (page: Page, name: string | RegExp) => page.getByRole('heading', { level: 1, name })
const weekdayName = (d: string) => new Date(`${d}T12:00`).toLocaleDateString('en-US', { weekday: 'long' })
/** The next given weekday (0 = Sunday) after today. */
const nextWeekday = (wd: number) => {
  for (let i = 1; i <= 7; i++) if (new Date(`${day(i)}T12:00`).getDay() === wd) return day(i)
  return day()
}
const open = async (page: Page, path: string, title: string | RegExp) => {
  await page.goto(`/tasks/${path}`)
  await expect(heading(page, title)).toBeVisible()
}
/** Open Quick add the way you would on this device: the add button on a phone, Q on a computer. */
async function openQuickAdd(page: Page, isMobile: boolean) {
  if (isMobile) await page.getByRole('button', { name: /^(Add task|\+ Add)$/ }).click()
  else await page.keyboard.press('q')
  const box = page.getByRole('dialog', { name: 'Quick add' })
  await expect(box).toBeVisible()
  return box
}
async function quickAdd(page: Page, text: string, isMobile: boolean) {
  const box = await openQuickAdd(page, isMobile)
  await box.getByLabel('Task name').fill(text)
  await box.getByRole('button', { name: 'Add task' }).click()
}

situation('T1', 'Everything in one line: "Pay water bill tomorrow 5pm #Home /Bills @errand p1 +Ann"', 'computer', async ({ page, app }) => {
  await app.people()
  const home = await app.project('Home')
  await app.send('post', '/tasks/sections', { id: id('s'), project_id: home.id, name: 'Bills', position: 1 })
  await open(page, 'today', 'Today')
  await quickAdd(page, 'Pay water bill tomorrow 5pm #Home /Bills @errand p1 +Ann', false)
  await page.goto(`/tasks/projects/${home.id}`)
  const t = row(page, 'Pay water bill')
  await expect(t).toContainText('Tomorrow 5 PM')
  await expect(t).toContainText('@errand')
  await expect(t.locator('.check.p1')).toBeVisible()
  const saved = (await app.tasks()).tasks[0]
  expect(saved).toMatchObject({ content: 'Pay water bill', due_date: day(1), due_time: '17:00', priority: 1, assignee: ANN })
})

situation('T2', 'In the car: add "Buy diapers" for today on the phone', 'phone', async ({ page, app }) => {
  await open(page, 'today', 'Today')
  await quickAdd(page, 'Buy diapers today', true)
  await expect(row(page, 'Buy diapers')).toBeVisible()
  expect((await app.tasks()).tasks[0]).toMatchObject({ content: 'Buy diapers', due_date: day() })
})

situation('T3', 'Trash goes out every Tuesday: check it off and it moves to the next Tuesday', 'both', async ({ page, app }) => {
  const tue = nextWeekday(2)
  await app.task('Take out trash', { due_date: tue, due_string: 'every tuesday', recurrence: { freq: 'week', interval: 1, weekdays: [2] } })
  await open(page, 'inbox', 'Inbox')
  await complete(page, 'Take out trash')
  await expect(toast(page)).toContainText('Next')
  await expect.poll(async () => (await app.tasks()).tasks[0].due_date).toBe(day(7 + Math.round((Date.parse(tue) - Date.parse(day())) / 864e5)))
})

situation('T4', 'Repeating dates read back the way they were typed', 'computer', async ({ page, app }) => {
  await open(page, 'inbox', 'Inbox')
  for (const [typed, shown] of [
    ['every other month on the 15th', 'every other month on the 15th'],
    ['every 3 weeks on mon', 'every 3 weeks on Mon'],
    ['every first workday', 'every first workday'],
    ['every 2nd saturday', 'every 2nd Sat'],
  ]) {
    await page.keyboard.press('q')
    const box = page.getByRole('dialog', { name: 'Quick add' })
    await box.getByLabel('Task name').fill(`Test ${typed}`)
    await expect(box.locator('.detected').first(), typed).toContainText(shown)
    await page.keyboard.press('Escape')
    await expect(box).toHaveCount(0)
  }
  void app
})

situation('T5', '"every! 10 days" counts from the day it gets done, not the day it was due', 'computer', async ({ page, app }) => {
  await app.task('Water the ferns', { due_date: day(-4), due_string: 'every! 10 days', recurrence: { freq: 'day', interval: 10, fromCompletion: true } })
  await open(page, 'today', 'Today')
  await complete(page, 'Water the ferns')
  await expect.poll(async () => (await app.tasks()).tasks[0].due_date).toBe(day(10))
})

situation('T6', 'A daily task done two days late moves to tomorrow, not to today again', 'both', async ({ page, app }) => {
  await app.task('Take vitamins', { due_date: day(-2), due_string: 'every day', recurrence: { freq: 'day', interval: 1 } })
  await open(page, 'today', 'Today')
  await complete(page, 'Take vitamins')
  await expect.poll(async () => (await app.tasks()).tasks[0].due_date).toBe(day(1))
})

situation('T7', 'Checked off the wrong thing: Undo puts it right back', 'both', async ({ page, app }) => {
  await app.task('Book flights', { due_date: day() })
  await open(page, 'today', 'Today')
  await complete(page, 'Book flights')
  await expect(row(page, 'Book flights')).toHaveCount(0)
  await toast(page).getByRole('button', { name: 'Undo' }).click()
  await expect(row(page, 'Book flights')).toBeVisible()
  await expect.poll(async () => (await app.tasks()).tasks[0].completed_at).toBeNull()
})

situation('T8', 'Deleted the wrong task, with its sub-tasks: Undo brings all of it back', 'both', async ({ page, app }) => {
  const t = await app.task('Plan birthday', { due_date: day() })
  await app.task('Order cake', { parent_id: t.id })
  await open(page, 'today', 'Today')
  await row(page, 'Plan birthday').locator('.task-main').click()
  await detail(page).getByRole('button', { name: 'More actions' }).click()
  await detail(page).getByRole('button', { name: 'Delete task' }).click()
  await expect(row(page, 'Plan birthday')).toHaveCount(0)
  await toast(page).getByRole('button', { name: 'Undo' }).click()
  await expect(row(page, 'Plan birthday')).toBeVisible()
  await expect.poll(async () => (await app.tasks()).tasks.length).toBe(2)
})

situation('T9', 'Monday morning with a pile of overdue tasks: move them all to today', 'both', async ({ page, app }) => {
  await app.task('Return library books', { due_date: day(-3) })
  await app.task('Pay sitter', { due_date: day(-1), due_time: '09:00' })
  await app.task('Clean gutters', { due_date: day(-2), due_string: 'every month', recurrence: { freq: 'month', interval: 1 } })
  await open(page, 'today', 'Today')
  await expect(page.getByRole('heading', { name: 'Overdue' })).toBeVisible()
  await page.getByRole('button', { name: /Reschedule/ }).click()
  const choose = page.getByRole('button', { name: /^Today/ })
  if (await choose.count()) await choose.first().click()
  await expect(page.getByRole('heading', { name: 'Overdue' })).toHaveCount(0)
  await expect.poll(async () => (await app.tasks()).tasks.map((t) => t.due_date)).toEqual([day(), day(), day()])
  const all = (await app.tasks()).tasks
  expect(all.find((t) => t.content === 'Clean gutters')?.recurrence).toMatchObject({ freq: 'month' })
})

situation('T10', 'A packing list: three sub-tasks, check two, then finish the whole thing', 'both', async ({ page, app }) => {
  const t = await app.task('Pack for trip', { due_date: day() })
  for (const s of ['Chargers', 'Passports', 'Snacks']) await app.task(s, { parent_id: t.id })
  await open(page, 'inbox', 'Inbox')
  await complete(page, 'Chargers')
  await complete(page, 'Passports')
  await expect(row(page, 'Pack for trip')).toContainText('2/3')
  await page.getByRole('listitem').filter({ hasText: 'Pack for trip' }).first().getByRole('button', { name: 'Complete task' }).click()
  await expect(row(page, 'Snacks')).toHaveCount(0)
  await expect.poll(async () => (await app.tasks()).tasks.filter((x) => !x.completed_at).length).toBe(0)
})

situation('T11', 'Weekly cleaning has a checklist: next week every item is unchecked again', 'both', async ({ page, app }) => {
  const t = await app.task('Clean the house', { due_date: day(), due_string: 'every week', recurrence: { freq: 'week', interval: 1 } })
  for (const s of ['Vacuum', 'Mop']) await app.task(s, { parent_id: t.id })
  await open(page, 'inbox', 'Inbox')
  await complete(page, 'Vacuum')
  await complete(page, 'Mop')
  await expect(row(page, 'Vacuum')).toHaveCount(0)
  await complete(page, 'Clean the house')
  await expect(row(page, 'Vacuum')).toBeVisible()
  await expect(row(page, 'Mop')).toBeVisible()
  await expect.poll(async () => (await app.tasks()).tasks.filter((x) => !x.completed_at).length).toBe(3)
})

situation('T12', 'Will gives Ann a task and it shows up in her "Assigned to me"', 'both', async ({ page, ann, app }) => {
  await app.people()
  await app.task('Call the dentist')
  await open(page, 'inbox', 'Inbox')
  await row(page, 'Call the dentist').locator('.task-main').click()
  await detail(page).getByLabel('Assignee').selectOption({ label: 'Ann tester' })
  await expect.poll(async () => (await app.tasks()).tasks[0].assignee).toBe(ANN)
  await open(ann, 'assigned', 'Assigned to me')
  await expect(row(ann, 'Call the dentist')).toBeVisible()
})

situation('T13', 'Find a task on the phone by typing part of its name', 'phone', async ({ page, app }) => {
  await app.task('Renew car registration', { due_date: day(40) })
  await open(page, 'today', 'Today')
  await page.getByRole('button', { name: 'Search', exact: true }).filter({ visible: true }).click()
  await page.getByRole('combobox', { name: 'Search everything' }).fill('regist')
  await page.getByRole('option', { name: /Renew car registration/ }).tap()
  await expect(detail(page)).toContainText('Renew car registration')
})

situation('T14', 'Start a new project from the phone', 'phone', async ({ page, app }) => {
  await open(page, 'today', 'Today')
  await page.getByRole('link', { name: 'Browse' }).click()
  await page.getByRole('button', { name: 'Add project' }).click()
  const box = page.getByRole('dialog', { name: 'Add project' })
  await box.getByLabel('Name').fill('Nursery')
  await box.getByRole('button', { name: /Add|Save/ }).click()
  await expect(heading(page, 'Nursery')).toBeVisible()
  expect((await app.tasks()).projects.map((p) => p.name)).toEqual(['Nursery'])
})

situation('T15', 'Drag tasks into a better order with the mouse, and it sticks', 'computer', async ({ page, app }) => {
  for (const n of ['First', 'Second', 'Third']) await app.task(n)
  await open(page, 'inbox', 'Inbox')
  await expect(page.locator('.task-content')).toHaveText(['First', 'Second', 'Third'])
  const from = (await row(page, 'Third').boundingBox())!
  const to = (await row(page, 'First').boundingBox())!
  await page.mouse.move(from.x + 200, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(to.x + 200, to.y + 30, { steps: 8 })
  await page.mouse.move(to.x + 200, to.y + 4, { steps: 4 })
  await page.mouse.up()
  await expect(page.locator('.task-content')).toHaveText(['Third', 'First', 'Second'])
  await page.reload()
  await expect(page.locator('.task-content')).toHaveText(['Third', 'First', 'Second'])
})

situation('T16', 'Reorder a list with a finger: press, hold and drag', 'phone', async ({ page, app }) => {
  for (const n of ['First', 'Second', 'Third']) await app.task(n)
  await open(page, 'inbox', 'Inbox')
  const from = (await row(page, 'Third').boundingBox())!
  const to = (await row(page, 'First').boundingBox())!
  const touch = await page.context().newCDPSession(page)
  const at = (x: number, y: number) => [{ x: Math.round(x), y: Math.round(y) }]
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(from.x + 150, from.y + from.height / 2) })
  await page.waitForTimeout(600)
  for (let i = 1; i <= 8; i++)
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(from.x + 150, from.y + from.height / 2 + ((to.y + 4 - from.y - from.height / 2) * i) / 8) })
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(page.locator('.task-content')).toHaveText(['Third', 'First', 'Second'])
})

situation('T17', 'Paste a five-line shopping list and get five tasks', 'both', async ({ page, app, isMobile }) => {
  await open(page, 'inbox', 'Inbox')
  const box = await openQuickAdd(page, isMobile)
  await box.getByLabel('Task name').evaluate((el) => {
    const data = new DataTransfer()
    data.setData('text/plain', 'Milk\nEggs\nBread\n\n- Butter\n* Apples p2')
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  })
  await page.getByRole('button', { name: 'Add 5 tasks' }).click()
  await expect.poll(async () => (await app.tasks()).tasks.map((t) => t.content).sort()).toEqual(['Apples', 'Bread', 'Butter', 'Eggs', 'Milk'])
})

situation('T18', 'Rename a project and its tasks stay put', 'both', async ({ page, app }) => {
  const p = await app.project('Hosue')
  await app.task('Fix the gate', { project_id: p.id })
  await page.goto(`/tasks/projects/${p.id}`)
  await page.getByTitle('Project options').click()
  await page.getByRole('button', { name: /^(Edit|Rename)/ }).click()
  const box = page.getByRole('dialog', { name: 'Edit project' })
  await box.getByLabel('Name').fill('House')
  await box.getByRole('button', { name: 'Save' }).click()
  await expect(heading(page, 'House')).toBeVisible()
  await expect(row(page, 'Fix the gate')).toBeVisible()
})

situation('T19', 'Deleted a whole project by mistake: Undo brings back the project and every task', 'both', async ({ page, app }) => {
  const p = await app.project('Taxes')
  await app.task('Find W-2', { project_id: p.id })
  await app.task('Call accountant', { project_id: p.id })
  await page.goto(`/tasks/projects/${p.id}`)
  await page.getByTitle('Project options').click()
  await page.getByRole('button', { name: 'Delete project' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
  await toast(page).getByRole('button', { name: 'Undo' }).click()
  await page.goto(`/tasks/projects/${p.id}`)
  await expect(row(page, 'Find W-2')).toBeVisible()
  await expect(row(page, 'Call accountant')).toBeVisible()
})

situation('T20', 'Words that only look like dates stay in the name', 'computer', async ({ page, app }) => {
  await open(page, 'inbox', 'Inbox')
  for (const text of ['Buy sun screen', 'Ask Tom about May flowers', 'Return 5 books', 'Read chapter 3/4 of the book club pick']) {
    await quickAdd(page, text, false)
    await expect(page.getByRole('dialog')).toHaveCount(0)
  }
  await expect.poll(async () => (await app.tasks()).tasks.length).toBe(4)
  const saved = (await app.tasks()).tasks
  expect(saved.map((t) => [t.content, t.due_date])).toEqual([
    ['Buy sun screen', null],
    ['Ask Tom about May flowers', null],
    ['Return 5 books', null],
    ['Read chapter 3/4 of the book club pick', null],
  ])
})

situation('T21', "This week the trash goes out a day later: move just this one, it still repeats", 'both', async ({ page, app }) => {
  const tue = nextWeekday(2)
  await app.task('Take out trash', { due_date: tue, due_string: 'every tuesday', recurrence: { freq: 'week', interval: 1, weekdays: [2] } })
  await open(page, 'inbox', 'Inbox')
  await row(page, 'Take out trash').locator('.task-main').click()
  await detail(page).getByRole('button', { name: new RegExp(`${weekdayName(tue)}|Tomorrow|${tue.slice(8).replace(/^0/, '')}`) }).first().click()
  await detail(page).getByRole('button', { name: /^Tomorrow/ }).last().click()
  await expect.poll(async () => (await app.tasks()).tasks[0].due_date).toBe(day(1))
  expect((await app.tasks()).tasks[0].recurrence, 'still repeats').toMatchObject({ weekdays: [2] })
})

situation('T22', 'Planning the week: add a task to a day in Upcoming', 'both', async ({ page, app }) => {
  await open(page, 'upcoming', 'Upcoming')
  const third = page.getByRole('region', { name: weekdayName(day(2)) }).first()
  await third.getByRole('button', { name: 'Add task' }).click()
  await third.getByLabel('Task name').fill('Pick up suit')
  await page.keyboard.press('Enter')
  await expect(third.getByText('Pick up suit')).toBeVisible()
  await expect.poll(async () => (await app.tasks()).tasks[0]?.due_date).toBe(day(2))
})

situation('T23', 'Tag a few things @errand and see them together', 'both', async ({ page, app, isMobile }) => {
  await open(page, 'inbox', 'Inbox')
  await quickAdd(page, 'Drop off dry cleaning @errand', isMobile)
  await quickAdd(page, 'Mail package @Errand', isMobile)
  await expect.poll(async () => (await app.tasks()).tasks.length).toBe(2)
  const labels = (await app.tasks()).labels
  expect(labels).toHaveLength(1)
  await page.goto(`/tasks/labels/${labels[0].id}`)
  await expect(page.getByRole('listitem')).toHaveCount(2)
})

situation('T24', 'Odd names: very long, emoji, and <b>code</b> show exactly as typed', 'both', async ({ page, app }) => {
  const long = 'Remember to ask the neighbors whether they can feed the cat '.repeat(8).trim()
  await app.task(long)
  await app.task('🎂 Order cake <b>now</b> & "pay" for it')
  await app.task('Supercalifragilisticexpialidocious'.repeat(6))
  await open(page, 'inbox', 'Inbox')
  await expect(page.getByText('🎂 Order cake <b>now</b> & "pay" for it')).toBeVisible()
  await expect(page.getByText(long)).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
})

situation('T25', 'No mouse: arrow to a task, Enter to open, Escape, then E to check it off', 'computer', async ({ page, app }) => {
  await app.task('Alpha', { due_date: day() })
  await app.task('Beta', { due_date: day() })
  await open(page, 'today', 'Today')
  await expect(row(page, 'Beta')).toBeVisible()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect(row(page, 'Beta')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(detail(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(detail(page)).toHaveCount(0)
  await page.keyboard.press('e')
  await expect(row(page, 'Beta')).toHaveCount(0)
})

situation('T26', 'A web address in a task can be clicked', 'both', async ({ page, app }) => {
  await app.task('Order filters https://example.com/filters?size=16x25', { description: 'Compare with www.example.org/deals first' })
  await open(page, 'inbox', 'Inbox')
  await row(page, 'Order filters').locator('.task-main').click({ position: { x: 20, y: 5 } })
  await expect(detail(page).getByRole('link', { name: /example.com\/filters/ })).toHaveAttribute('href', 'https://example.com/filters?size=16x25')
  await expect(detail(page).getByRole('link', { name: /www.example.org/ })).toHaveAttribute('href', 'https://www.example.org/deals')
})

situation('T27', 'Checked it off yesterday but it is not done: bring it back from Completed', 'both', async ({ page, app }) => {
  const t = await app.task('Hang pictures')
  await app.send('post', `/tasks/items/${t.id}/complete`, { completion_id: id('c') })
  await open(page, 'completed', 'Completed')
  await page.getByText('Hang pictures').first().waitFor()
  await page.getByRole('button', { name: /^(Undo|Not done)/ }).first().click()
  await open(page, 'inbox', 'Inbox')
  await expect(row(page, 'Hang pictures')).toBeVisible()
})

situation('T28', 'The internet drops while adding a task: it says so, keeps the task, and saves it once back', 'both', async ({ page, app, isMobile }) => {
  await open(page, 'inbox', 'Inbox')
  await page.route('**/api/**', (r) => r.abort())
  await quickAdd(page, 'Typed in the elevator', isMobile)
  await expect(page.getByRole('alert')).toContainText("Can't reach the server")
  await expect(row(page, 'Typed in the elevator')).toBeVisible()
  expect((await app.tasks()).tasks).toHaveLength(0)
  await page.unroute('**/api/**')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect.poll(async () => (await app.tasks()).tasks.map((t) => t.content)).toEqual(['Typed in the elevator'])
  await expect(page.getByRole('alert')).toHaveCount(0)
})

situation('T29', "At 9 at night, today is still today", 'computer', async ({ page, app }) => {
  // 9 PM Eastern is already tomorrow in UTC.
  await page.clock.setFixedTime(new Date(`${day()}T21:00:00`))
  await app.task('Lock the shed', { due_date: day() })
  await open(page, 'today', 'Today')
  await expect(row(page, 'Lock the shed')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Overdue' })).toHaveCount(0)
  await quickAdd(page, 'Set coffee timer today', false)
  await expect.poll(async () => (await app.tasks()).tasks.find((t) => t.content === 'Set coffee timer')?.due_date).toBe(day())
})

situation('T30', 'Ann renames a task while Will changes its date: both changes are kept', 'both', async ({ page, ann, app }) => {
  await app.task('Diner with Bob', { due_date: day() })
  await open(page, 'today', 'Today')
  await open(ann, 'today', 'Today')
  await row(ann, 'Diner with Bob').locator('.task-main').click()
  await row(page, 'Diner with Bob').locator('.task-main').click()
  await detail(ann).getByLabel('Task name', { exact: true }).fill('Dinner with Bob')
  await ann.keyboard.press('Escape')
  await detail(page).getByRole('button', { name: /^Today/ }).first().click()
  await detail(page).getByRole('button', { name: /^Tomorrow/ }).last().click()
  await page.keyboard.press('Escape')
  await expect.poll(async () => (await app.tasks()).tasks[0]).toMatchObject({ content: 'Dinner with Bob', due_date: day(1) })
})

situation('T31', 'Ann deletes the task Will is looking at', 'both', async ({ page, app }) => {
  const t = await app.task('Old idea', { due_date: day() })
  await open(page, 'today', 'Today')
  await row(page, 'Old idea').locator('.task-main').click()
  await expect(detail(page)).toBeVisible()
  await app.send('delete', `/tasks/items/${t.id}`, undefined, ANN)
  await comeBack(page)
  await expect(detail(page)).toHaveCount(0)
  await expect(page.getByText('Nothing due today')).toBeVisible()
})

situation('T32', 'Change the name shown for Ann', 'computer', async ({ page, app }) => {
  await app.people()
  await page.goto('/tasks/labels')
  const field = page.getByLabel(`Name for ${ANN}`)
  await field.fill('Annie')
  await field.blur()
  await expect.poll(async () => (await app.tasks()).people.find((p) => p.email === ANN)?.name).toBe('Annie')
})

situation('T33', 'On the phone, the date picker of an open task fits on the screen', 'phone', async ({ page, app }) => {
  await app.task('Oil change', { due_date: day() })
  await open(page, 'today', 'Today')
  await row(page, 'Oil change').locator('.task-main').click()
  await detail(page).getByRole('button', { name: /^Today/ }).first().click()
  const box = (await page.locator('.due-panel').boundingBox())!
  const size = page.viewportSize()!
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(size.width)
  await page.locator('.due-panel').getByRole('button', { name: /^Tomorrow/ }).click()
  await expect.poll(async () => (await app.tasks()).tasks[0].due_date).toBe(day(1))
})

situation('T34', 'Leave a note on a task for each other', 'both', async ({ page, ann, app }) => {
  await app.people()
  await app.task('Fix dishwasher', { due_date: day() })
  await open(page, 'today', 'Today')
  await row(page, 'Fix dishwasher').locator('.task-main').click()
  await detail(page).getByLabel('Add a comment').fill('Part arrives Friday')
  await detail(page).getByRole('button', { name: 'Comment', exact: true }).click()
  await expect(detail(page).getByText('Part arrives Friday')).toBeVisible()
  await open(ann, 'today', 'Today')
  await row(ann, 'Fix dishwasher').locator('.task-main').click()
  await expect(detail(ann).getByText('Part arrives Friday')).toBeVisible()
  await expect(detail(ann)).toContainText('Will')
})

situation('T35', 'Save a view of "overdue or due today, and priority 1"', 'both', async ({ page, app }) => {
  await app.task('Urgent today', { due_date: day(), priority: 1 })
  await app.task('Urgent late', { due_date: day(-1), priority: 1 })
  await app.task('Calm today', { due_date: day() })
  await app.task('Urgent someday', { priority: 1 })
  await page.goto('/tasks/labels')
  await page.getByRole('button', { name: 'Add filter' }).click()
  const box = page.getByRole('dialog', { name: 'Add filter' })
  await box.getByLabel('Name').fill('Do first')
  await box.getByLabel('Filter', { exact: true }).fill('(overdue | today) & p1')
  await box.getByRole('button', { name: /Add|Save/ }).click()
  await page.getByRole('link', { name: 'Do first' }).first().click()
  await expect(page.getByRole('listitem')).toHaveCount(2)
  await expect(row(page, 'Urgent today')).toBeVisible()
  await expect(row(page, 'Urgent late')).toBeVisible()
})

situation('T36', 'Move five tasks to Saturday at once', 'computer', async ({ page, app }) => {
  for (const n of ['One', 'Two', 'Three', 'Four', 'Five']) await app.task(n, { due_date: day() })
  await open(page, 'today', 'Today')
  await expect(row(page, 'Five')).toBeVisible()
  await page.getByRole('button', { name: 'Select tasks' }).click()
  for (const n of ['One', 'Two', 'Three', 'Four', 'Five']) await row(page, n).locator('.task-main').click()
  const bar = page.getByRole('toolbar', { name: 'Selected tasks' })
  await expect(bar).toContainText('5 selected')
  await bar.getByRole('button', { name: 'Date' }).click()
  await page.getByPlaceholder(/Type a date/).fill('saturday')
  await page.keyboard.press('Enter')
  const sat = new Date(`${day()}T12:00`).getDay() === 6 ? day() : nextWeekday(6)
  await expect.poll(async () => (await app.tasks()).tasks.map((t) => t.due_date)).toEqual(Array(5).fill(sat))
  void WILL
})

situation('T37', 'Ctrl-click two, Shift-click a run of them, and make them all priority 1; Undo', 'computer', async ({ page, app }) => {
  for (const n of ['One', 'Two', 'Three', 'Four', 'Five']) await app.task(n, { due_date: day() })
  await open(page, 'today', 'Today')
  await row(page, 'One').locator('.task-main').click({ modifiers: ['ControlOrMeta'] })
  await row(page, 'Three').locator('.task-main').click({ modifiers: ['ControlOrMeta'] })
  await row(page, 'Five').locator('.task-main').click({ modifiers: ['Shift'] })
  const bar = page.getByRole('toolbar', { name: 'Selected tasks' })
  await expect(bar).toContainText('4 selected')
  await bar.getByRole('button', { name: 'Priority' }).click()
  await page.getByRole('button', { name: 'Priority 1' }).click()
  const p1 = async () => (await app.tasks()).tasks.filter((t) => t.priority === 1).map((t) => t.content).sort()
  await expect.poll(p1).toEqual(['Five', 'Four', 'One', 'Three'])
  await undo(page)
  await expect.poll(p1).toEqual([])
})

situation('T38', 'Back from a trip: move everything overdue to tomorrow, and what repeats still repeats', 'both', async ({ page, app }) => {
  await app.task('Water plants', { due_date: day(-3), due_string: 'every week', recurrence: { freq: 'week', interval: 1, weekdays: [1] } })
  await app.task('Return library books', { due_date: day(-5), due_time: '09:00' })
  await app.task('Not late', { due_date: day() })
  await open(page, 'today', 'Today')
  await page.getByRole('button', { name: 'Reschedule' }).click()
  await page.getByRole('button', { name: /^Tomorrow/ }).click()
  await expect(page.getByRole('status')).toContainText('2 tasks moved to Tomorrow')
  await expect(row(page, 'Water plants')).toHaveCount(0)
  const dates = async () => (await app.tasks()).tasks.map((t) => [t.content, t.due_date, t.due_time, !!t.recurrence])
  await expect.poll(dates).toEqual([['Water plants', day(1), null, true], ['Return library books', day(1), '09:00', false], ['Not late', day(), null, false]])
  await undo(page)
  await expect(row(page, 'Water plants')).toBeVisible()
  await expect.poll(dates).toEqual([['Water plants', day(-3), null, true], ['Return library books', day(-5), '09:00', false], ['Not late', day(), null, false]])
})

situation('T39', 'Pack for the next trip: duplicate the list, with everything unchecked again', 'both', async ({ page, app }) => {
  const trip = await app.task('Pack for Maine')
  await app.task('Socks', { parent_id: trip.id })
  const done = await app.task('Toothbrush', { parent_id: trip.id })
  await app.send('post', `/tasks/items/${done.id}/complete`, { completion_id: id('c') })
  await open(page, 'inbox', 'Inbox')
  await expect(row(page, 'Pack for Maine')).toContainText('1/2')
  await row(page, 'Pack for Maine').locator('.task-main').click()
  await detail(page).getByRole('button', { name: 'More actions' }).click()
  await detail(page).getByRole('button', { name: 'Duplicate' }).click()
  await page.keyboard.press('Escape')
  await expect(row(page, 'Pack for Maine')).toHaveCount(2)
  await expect(row(page, 'Pack for Maine').last()).toContainText('0/2')
  await expect.poll(async () => (await app.tasks()).tasks.filter((t) => t.content === 'Toothbrush').map((t) => !!t.completed_at)).toEqual([true, false])
})

situation('T40', 'Closed the task halfway through typing a comment: it is still there', 'both', async ({ page, app }) => {
  await app.task('Fix dishwasher', { due_date: day() })
  await open(page, 'today', 'Today')
  const openIt = () => row(page, 'Fix dishwasher').locator('.task-main').click()
  await openIt()
  await detail(page).getByLabel('Add a comment').fill('The part number is')
  await detail(page).getByRole('button', { name: 'Close' }).click()
  await openIt()
  await expect(detail(page).getByLabel('Add a comment')).toHaveValue('The part number is')
  await detail(page).getByLabel('Add a comment').fill('The part number is 77-B')
  await detail(page).getByRole('button', { name: 'Comment', exact: true }).click()
  await expect(detail(page).getByText('The part number is 77-B')).toBeVisible()
  await detail(page).getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(detail(page).getByText('The part number is 77-B')).toHaveCount(0)
  await undo(page)
  await expect(detail(page).getByText('The part number is 77-B')).toBeVisible()
  await detail(page).getByRole('button', { name: 'Close' }).click()
  await expect(row(page, 'Fix dishwasher')).toContainText('💬 1')
})

situation('T41', 'Sold the car: the oil change every 6 months can stop for good', 'both', async ({ page, app }) => {
  await app.task('Oil change', { due_date: day(), due_string: 'every 6 months', recurrence: { freq: 'month', interval: 6 } })
  await open(page, 'today', 'Today')
  await row(page, 'Oil change').locator('.task-main').click()
  await detail(page).getByRole('button', { name: 'More actions' }).click()
  await detail(page).getByRole('button', { name: 'Complete forever' }).click()
  await expect.poll(async () => !!(await app.tasks()).tasks[0].completed_at).toBe(true)
})

situation('T42', 'Hands on the keyboard: G U to Upcoming, 1 for priority, T for the date, X and E for several', 'computer', async ({ page, app }) => {
  for (const n of ['Alpha', 'Beta', 'Gamma']) await app.task(n, { due_date: day() })
  await open(page, 'today', 'Today')
  await expect(row(page, 'Gamma')).toBeVisible()
  await page.keyboard.press('g')
  await page.keyboard.press('u')
  await expect(page.getByRole('heading', { name: 'Upcoming' })).toBeVisible()
  await page.keyboard.press('j')
  await page.keyboard.press('1')
  await expect.poll(async () => (await app.tasks()).tasks.find((t) => t.content === 'Alpha')!.priority).toBe(1)
  await page.keyboard.press('t')
  await page.getByPlaceholder(/Type a date/).fill('in 3 days')
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await app.tasks()).tasks.find((t) => t.content === 'Alpha')!.due_date).toBe(day(3))
  await row(page, 'Beta').focus()
  await page.keyboard.press('x')
  await page.keyboard.press('j')
  await page.keyboard.press('x')
  await expect(page.getByRole('toolbar', { name: 'Selected tasks' })).toContainText('2 selected')
  await page.keyboard.press('e')
  await expect.poll(async () => (await app.tasks()).tasks.filter((t) => t.completed_at).map((t) => t.content).sort()).toEqual(['Beta', 'Gamma'])
})

situation('T43', 'Rename a project that a saved filter mentions, and the filter still works', 'computer', async ({ page, app }) => {
  const p = await app.project('Home')
  await app.task('Fix the gate', { project_id: p.id, priority: 1 })
  await app.task('Paint the shed', { project_id: p.id })
  await app.send('post', '/tasks/filters', { id: id('f'), name: 'Home first', query: '#Home & p1', favorite: true })
  await page.goto(`/tasks/projects/${p.id}`)
  await page.getByTitle('Project options').click()
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  await page.getByRole('dialog', { name: 'Edit project' }).getByLabel('Name').fill('House & Yard')
  await page.keyboard.press('Enter')
  await expect(heading(page, 'House & Yard')).toBeVisible()
  await page.getByRole('navigation', { name: 'Favorites' }).getByRole('link', { name: 'Home first' }).click()
  await expect(heading(page, 'Home first')).toBeVisible()
  await expect(page.getByRole('listitem')).toHaveCount(1)
  await expect(row(page, 'Fix the gate')).toBeVisible()
})

situation('T44', 'Put a finished project away: its tasks leave Today, and it can come back', 'both', async ({ page, app }) => {
  const p = await app.project('Bathroom remodel')
  await app.task('Pick tiles', { project_id: p.id, due_date: day() })
  await app.task('Buy milk', { due_date: day() })
  await page.goto(`/tasks/projects/${p.id}`)
  await page.getByTitle('Project options').click()
  await page.getByRole('button', { name: 'Archive', exact: true }).click()
  await expect(page.getByText('This project is archived.')).toBeVisible()
  await open(page, 'today', 'Today')
  await expect(row(page, 'Buy milk')).toBeVisible()
  await expect(row(page, 'Pick tiles')).toHaveCount(0)
  await open(page, 'browse', 'Browse')
  await page.getByRole('link', { name: 'Archived projects' }).last().click()
  await expect(heading(page, 'Archived projects')).toBeVisible()
  await page.getByRole('button', { name: 'Unarchive' }).click()
  await open(page, 'today', 'Today')
  await expect(row(page, 'Pick tiles')).toBeVisible()
})

situation('T45', 'Put Garden inside Home, fold it away, and take it out again', 'both', async ({ page, app }) => {
  await app.project('Home')
  const garden = await app.project('Garden')
  await page.goto(`/tasks/projects/${garden.id}`)
  await page.getByTitle('Project options').click()
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  const box = page.getByRole('dialog', { name: 'Edit project' })
  await box.getByLabel('Inside').selectOption({ label: 'Home' })
  await box.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('main').getByRole('link', { name: 'Home' })).toBeVisible()
  await open(page, 'browse', 'Browse')
  const list = page.getByRole('main').getByRole('navigation', { name: 'Projects' })
  await expect(list.getByRole('link')).toHaveText([/Home/, /Garden/])
  await list.getByRole('button', { name: 'Hide the projects in Home' }).click()
  await expect(list.getByRole('link')).toHaveText([/Home/])
  await list.getByRole('button', { name: 'Show the projects in Home' }).click()
  await list.getByRole('link', { name: 'Garden' }).click()
  await page.getByTitle('Project options').click()
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  await box.getByLabel('Inside').selectOption({ label: 'No other project' })
  await box.getByRole('button', { name: 'Save' }).click()
  await expect.poll(async () => (await app.tasks()).projects.map((p) => p.parent_id)).toEqual([null, null])
})

situation('T46', 'Keep the lists used most at the top: a project, a label and a filter as favorites', 'both', async ({ page, app, isMobile }) => {
  const p = await app.project('Groceries')
  await app.send('post', '/tasks/labels', { id: id('l'), name: 'errand' })
  await app.send('post', '/tasks/filters', { id: id('f'), name: 'No date yet', query: 'no date' })
  await page.goto(`/tasks/projects/${p.id}`)
  await page.getByTitle('Project options').click()
  await page.getByRole('button', { name: 'Add to favorites' }).click()
  await open(page, 'labels', 'Filters & labels')
  for (const name of ['No date yet', 'errand']) {
    await page.getByRole('button', { name: new RegExp(`options for ${name}`) }).click()
    await page.getByRole('button', { name: 'Add to favorites' }).click()
  }
  if (isMobile) await open(page, 'browse', 'Browse')
  await expect(page.getByRole('navigation', { name: 'Favorites' }).getByRole('link')).toHaveText([/Groceries/, /No date yet/, /@errand/])
})

situation('T47', 'Drag a task from Inbox onto a project in the sidebar, and onto Today', 'computer', async ({ page, app }) => {
  const p = await app.project('Garden')
  await app.task('Buy mulch')
  await app.task('Call Mom')
  await open(page, 'inbox', 'Inbox')
  const side = page.locator('.sidebar')
  await drag(page, row(page, 'Buy mulch'), side.getByRole('link', { name: 'Garden' }))
  await expect(row(page, 'Buy mulch')).toHaveCount(0)
  await expect.poll(async () => (await app.tasks()).tasks.find((t) => t.content === 'Buy mulch')!.project_id).toBe(p.id)
  await undo(page)
  await expect(row(page, 'Buy mulch')).toBeVisible()
  await drag(page, row(page, 'Call Mom'), side.getByRole('link', { name: /^Today/ }))
  await expect.poll(async () => (await app.tasks()).tasks.find((t) => t.content === 'Call Mom')!.due_date).toBe(day())
})

situation('T48', "Start this year's trip from last year's: duplicate a project with its sections and tasks", 'both', async ({ page, app }) => {
  const p = await app.project('Trip to Maine')
  const s = id('s')
  await app.send('post', '/tasks/sections', { id: s, project_id: p.id, name: 'Pack', position: 1 })
  const clothes = await app.task('Clothes', { project_id: p.id, section_id: s })
  await app.task('Socks', { project_id: p.id, section_id: s, parent_id: clothes.id })
  await app.task('Book the ferry', { project_id: p.id })
  await page.goto(`/tasks/projects/${p.id}`)
  await page.getByTitle('Project options').click()
  await page.getByRole('button', { name: 'Duplicate', exact: true }).click()
  await expect(heading(page, 'Copy of Trip to Maine')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Pack' })).toBeVisible()
  await expect(page.locator('.task-content')).toHaveText(['Book the ferry', 'Clothes', 'Socks'])
  await expect.poll(async () => (await app.tasks()).tasks.length).toBe(6)
  const { projects, sections, tasks } = await app.tasks()
  const copy = projects.find((x) => x.name === 'Copy of Trip to Maine')!
  const section = sections.find((x) => x.project_id === copy.id)!
  expect(tasks.filter((t) => t.project_id === copy.id).map((t) => [t.content, t.section_id])).toEqual([['Clothes', section.id], ['Socks', section.id], ['Book the ferry', null]])
})

situation('T49', "A filter with a mistake in it says what's wrong before it can be saved", 'both', async ({ page, app }) => {
  await app.project('Home')
  await open(page, 'labels', 'Filters & labels')
  await page.getByRole('button', { name: 'Add filter' }).click()
  const box = page.getByRole('dialog', { name: 'Add filter' })
  await box.getByLabel('Name').fill('At home')
  await box.getByLabel('Filter', { exact: true }).fill('today & #Hoem')
  await expect(box.getByText('There\'s no project called “Hoem”')).toBeVisible()
  await expect(box.getByRole('button', { name: 'Add', exact: true })).toBeDisabled()
  await box.getByLabel('Filter', { exact: true }).fill('today & #Home')
  await expect(box.getByText('Shows 0 tasks now.')).toBeVisible()
  await box.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.getByRole('link', { name: 'At home' }).first()).toBeVisible()
})

situation('T50', 'Drag projects into another order in the sidebar', 'computer', async ({ page, app }) => {
  for (const n of ['Garden', 'House', 'Work']) await app.project(n)
  await open(page, 'today', 'Today')
  const list = page.locator('.sidebar').getByRole('navigation', { name: 'Projects' })
  await expect(list.getByRole('link')).toHaveText([/Garden/, /House/, /Work/])
  await drag(page, list.getByRole('link', { name: 'Work' }), list.getByRole('link', { name: 'Garden' }), 0.1)
  await expect(list.getByRole('link')).toHaveText([/Work/, /Garden/, /House/])
  await page.reload()
  await expect(list.getByRole('link')).toHaveText([/Work/, /Garden/, /House/])
})

situation('T51', 'Search finds words in a comment, and tasks already done', 'both', async ({ page, app }) => {
  const t = await app.task('Fix dishwasher')
  await app.send('post', '/tasks/comments', { id: id('c'), task_id: t.id, text: 'The part number is 77-B' })
  const done = await app.task('Order part 77-B')
  await app.send('post', `/tasks/items/${done.id}/complete`, { completion_id: id('c') })
  await open(page, 'search?q=77-b', 'Search tasks')
  await expect(row(page, 'Fix dishwasher')).toBeVisible()
  await expect(row(page, 'Order part 77-B')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Completed' })).toBeVisible()
})

/** Change one thing under Display. */
async function display(page: Page, change: (panel: Locator) => Promise<unknown>) {
  await page.getByRole('button', { name: 'Display' }).click()
  await change(page.locator('.popover'))
  await page.keyboard.press('Escape')
}
const column = (page: Page, name: string) => page.getByRole('region', { name, exact: true })

situation('T52', 'See a project as a board, and drag a task to the next column', 'computer', async ({ page, app }) => {
  const p = await app.project('Garage')
  const [todo, doing] = [id('s'), id('s')]
  await app.send('post', '/tasks/sections', { id: todo, project_id: p.id, name: 'To do', position: 1 })
  await app.send('post', '/tasks/sections', { id: doing, project_id: p.id, name: 'Doing', position: 2 })
  await app.task('Sort tools', { project_id: p.id, section_id: todo })
  await app.task('Hang shelves', { project_id: p.id, section_id: doing })
  await page.goto(`/tasks/projects/${p.id}`)
  await display(page, (d) => d.getByRole('button', { name: 'Board' }).click())
  await drag(page, row(page, 'Sort tools'), row(page, 'Hang shelves'), 0.9)
  await expect(column(page, 'Doing').getByRole('listitem')).toHaveText([/Hang shelves/, /Sort tools/])
  await expect(column(page, 'To do').getByRole('listitem')).toHaveCount(0)
  await page.reload()
  await expect(column(page, 'Doing').getByRole('listitem')).toHaveText([/Hang shelves/, /Sort tools/])
  const [a, b] = [(await column(page, 'To do').boundingBox())!, (await column(page, 'Doing').boundingBox())!]
  expect(b.x, 'columns next to each other').toBeGreaterThan(a.x + a.width - 1)
})

situation('T53', 'On the phone, swipe through the columns of a board without the page sliding away', 'phone', async ({ page, app }) => {
  const p = await app.project('Remodel')
  for (const [i, name] of ['Ideas', 'Ordered', 'Installed'].entries()) {
    const s = id('s')
    await app.send('post', '/tasks/sections', { id: s, project_id: p.id, name, position: i })
    await app.task(`Thing in ${name}`, { project_id: p.id, section_id: s })
  }
  await page.goto(`/tasks/projects/${p.id}`)
  await display(page, (d) => d.getByRole('button', { name: 'Board' }).click())
  await expect(row(page, 'Thing in Ideas')).toBeInViewport()
  await expect(row(page, 'Thing in Installed')).not.toBeInViewport()
  await page.locator('.board').evaluate((el) => el.scrollTo(700, 0))
  await expect(row(page, 'Thing in Installed')).toBeInViewport()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'the page itself stays put').toBe(true)
})

situation('T54', 'Group Today by person to see who does what; Ann keeps her own view', 'both', async ({ page, ann, app }) => {
  await app.people()
  await app.task('Call the plumber', { due_date: day(), assignee: ANN })
  await app.task('Mow the lawn', { due_date: day(), assignee: WILL })
  await app.task('Buy stamps', { due_date: day() })
  await open(page, 'today', 'Today')
  await display(page, (d) => d.getByLabel('Group by').selectOption({ label: 'Person' }))
  await expect(column(page, 'Ann tester').getByRole('listitem')).toHaveText([/Call the plumber/])
  await expect(column(page, 'Will tester').getByRole('listitem')).toHaveText([/Mow the lawn/])
  await expect(column(page, 'Nobody').getByRole('listitem')).toHaveText([/Buy stamps/])
  await open(ann, 'today', 'Today')
  await expect(row(ann, 'Buy stamps')).toBeVisible()
  await expect(column(ann, 'Nobody')).toHaveCount(0)
})

situation('T55', 'Sort a long list by name for a moment, then go back to the order it was in', 'both', async ({ page, app }) => {
  for (const n of ['Zucchini', 'apples', 'Milk']) await app.task(n)
  await open(page, 'inbox', 'Inbox')
  const names = page.locator('.task-content')
  await expect(names).toHaveText(['Zucchini', 'apples', 'Milk'])
  await display(page, (d) => d.getByLabel('Sort by').selectOption({ label: 'Name' }))
  await expect(names).toHaveText(['apples', 'Milk', 'Zucchini'])
  await display(page, (d) => d.getByLabel(/^Order/).selectOption({ label: 'Last to first' }))
  await expect(names).toHaveText(['Zucchini', 'Milk', 'apples'])
  await display(page, (d) => d.getByRole('button', { name: 'Back to normal' }).click())
  await expect(names).toHaveText(['Zucchini', 'apples', 'Milk'])
})

situation('T56', 'Plan the taxes for March 20 with a deadline of April 15', 'both', async ({ page, app, isMobile }) => {
  await open(page, 'inbox', 'Inbox')
  const box = await openQuickAdd(page, isMobile)
  await box.getByLabel('Task name').fill('File taxes mar 20 {apr 15}')
  await expect(box.getByText('Deadline → Apr 15')).toBeVisible()
  await box.getByRole('button', { name: 'Add task' }).click()
  await expect(row(page, 'File taxes')).toContainText(/Mar 20.*by Apr 15/)
  const saved = (await app.tasks()).tasks[0]
  expect(saved.content).toBe('File taxes')
  expect(String(saved.due_date).slice(5)).toBe('03-20')
  expect(String(saved.deadline).slice(5)).toBe('04-15')
  await row(page, 'File taxes').locator('.task-main').click()
  await detail(page).getByRole('button', { name: /by Apr 15/ }).click()
  await detail(page).getByRole('button', { name: 'No deadline' }).click()
  await expect.poll(async () => (await app.tasks()).tasks[0].deadline).toBeNull()
})

situation('T57', 'Planned for next week, but the deadline is today: it shows in Today', 'both', async ({ page, app }) => {
  await app.task('Renew passport', { due_date: day(7), deadline: day() })
  await app.task('Some other day', { due_date: day(7) })
  await open(page, 'today', 'Today')
  await expect(row(page, 'Renew passport')).toContainText('by today')
  await expect(page.getByRole('listitem')).toHaveCount(1)
})

situation('T58', "See what's already done in a project, below what's left", 'both', async ({ page, app }) => {
  const p = await app.project('Party')
  const done = await app.task('Send invitations', { project_id: p.id })
  await app.task('Order cake', { project_id: p.id })
  await app.send('post', `/tasks/items/${done.id}/complete`, { completion_id: id('c') })
  await page.goto(`/tasks/projects/${p.id}`)
  await expect(page.locator('.task-content')).toHaveText(['Order cake'])
  await display(page, (d) => d.getByLabel('Show completed').check())
  await expect(page.locator('.task-content')).toHaveText(['Order cake', 'Send invitations'])
  await row(page, 'Send invitations').getByRole('button', { name: 'Mark not done' }).click()
  await expect(page.locator('.task-content')).toHaveText(['Send invitations', 'Order cake'])
})

situation('T59', 'Put the sections of a project in another order, and fold one away for good', 'both', async ({ page, app }) => {
  const p = await app.project('Trip')
  for (const [i, name] of ['Before', 'Pack', 'After'].entries()) {
    const s = id('s')
    await app.send('post', '/tasks/sections', { id: s, project_id: p.id, name, position: i })
    await app.task(`Task ${name}`, { project_id: p.id, section_id: s })
  }
  await page.goto(`/tasks/projects/${p.id}`)
  const titles = page.locator('.section-head h2')
  await expect(titles).toHaveText(['Before', 'Pack', 'After'])
  await column(page, 'After').getByTitle('Section options').click()
  await page.getByRole('button', { name: 'Move up' }).click()
  await expect(titles).toHaveText(['Before', 'After', 'Pack'])
  await page.getByRole('button', { name: 'Hide Before' }).click()
  await expect(row(page, 'Task Before')).toHaveCount(0)
  await expect.poll(async () => (await app.tasks()).sections.map((s) => s.name)).toEqual(['Before', 'After', 'Pack'])
  await page.reload()
  await expect(titles).toHaveText(['Before', 'After', 'Pack'])
  await expect(row(page, 'Task Pack')).toBeVisible()
  await expect(row(page, 'Task Before')).toHaveCount(0)
})

situation('T60', 'Twelve tasks mention paint: see them all from Search, and narrow it down', 'both', async ({ page, app }) => {
  for (let i = 1; i <= 12; i++) await app.task(`Paint wall ${i}`, { due_date: day(i) })
  await app.task('Paint the fence')
  await open(page, 'today', 'Today')
  await page.getByRole('button', { name: 'Search', exact: true }).filter({ visible: true }).click()
  await page.getByRole('combobox', { name: 'Search everything' }).fill('paint')
  // The soonest ones first.
  await expect(page.getByRole('group', { name: 'Tasks' }).getByRole('option').first()).toContainText('Paint wall 1')
  await page.getByRole('option', { name: 'All 13 in Tasks' }).click()
  await expect(heading(page, 'Search tasks')).toBeVisible()
  await expect(page.locator('.task-row')).toHaveCount(13)
  await page.getByRole('searchbox', { name: 'Search tasks' }).fill('fence paint')
  await expect(page.locator('.task-row')).toHaveCount(1)
  await expect(row(page, 'Paint the fence')).toBeVisible()
})
