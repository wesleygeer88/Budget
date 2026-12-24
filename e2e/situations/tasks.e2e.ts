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
    await page.getByRole('alertdialog', { name: 'Close without saving?' }).getByRole('button', { name: 'Close' }).click()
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

const goals = (page: Page) => page.getByRole('region', { name: 'Goals' })

situation('T61', 'Type “Call Sam 5pm !30m”: a reminder half an hour before and at five, wherever you are in the app', 'both', async ({ page, app, isMobile }) => {
  await page.clock.install({ time: new Date(`${day(1)}T16:28:30`) })
  await open(page, 'today', 'Today')
  const box = await openQuickAdd(page, isMobile)
  await box.getByLabel('Task name').fill('Call Sam today 5pm !30m')
  await expect(box.getByText('Reminder → 30 min before')).toBeVisible()
  await box.getByRole('button', { name: 'Add task' }).click()
  await expect(row(page, 'Call Sam').getByTitle('Reminder: 30 min before')).toBeVisible()
  await expect.poll(async () => (await app.tasks()).tasks[0]).toMatchObject({ content: 'Call Sam', due_date: day(1), due_time: '17:00' })
  await page.goto('/budget')
  await expect(page.getByRole('main')).toBeVisible()
  await page.clock.runFor(60_000)
  await expect(toast(page)).not.toContainText('Call Sam')
  await page.clock.runFor(60_000)
  await expect(toast(page)).toContainText('Call Sam · Today 5 PM')
  await toast(page).getByRole('button', { name: 'Open' }).click()
  await expect(detail(page).getByLabel('Task name')).toHaveValue('Call Sam')
  await page.keyboard.press('Escape')
  await expect(toast(page)).not.toContainText('Call Sam')
  await page.clock.fastForward(30 * 60_000)
  await expect(toast(page)).toContainText('Call Sam · Today 5 PM')
})

situation('T62', "Reminded of my tasks with a time, not of Ann's, and no longer once Ann moves it", 'both', async ({ page, app }) => {
  await app.people()
  const mine = await app.task('Dentist', { due_date: day(1), due_time: '15:00' })
  await app.task('Oil change', { due_date: day(1), due_time: '15:00', assignee: ANN })
  await page.clock.install({ time: new Date(`${day(1)}T14:59:30`) })
  await open(page, 'today', 'Today')
  await page.clock.runFor(60_000)
  await expect(toast(page)).toContainText('Dentist · Today 3 PM')
  await expect(toast(page)).not.toContainText('Oil change')
  await app.send('patch', `/tasks/items/${mine.id}`, { due_date: day(2) }, ANN)
  await comeBack(page)
  await expect(toast(page)).not.toContainText('Dentist')
})

situation('T63', "Remind me on a day of its own of something without a date, and an hour before something with a time", 'both', async ({ page, app }) => {
  await app.task('Water the ferns')
  await app.task('Haircut', { due_date: day(1), due_time: '15:00' })
  await open(page, 'inbox', 'Inbox')
  await row(page, 'Water the ferns').locator('.task-main').click()
  await detail(page).getByRole('button', { name: 'No reminder' }).click()
  await page.getByLabel('Type a reminder').fill('in 3 days at 9am')
  await page.getByLabel('Type a reminder').press('Enter')
  const when = `${weekdayName(day(3))} 9 AM`
  await expect(detail(page).getByRole('button', { name: when })).toBeVisible()
  await detail(page).getByRole('button', { name: 'Close' }).click()
  await expect(row(page, 'Water the ferns').getByTitle(`Reminder: ${when}`)).toBeVisible()
  await row(page, 'Haircut').locator('.task-main').click()
  await detail(page).getByRole('button', { name: 'At the time' }).click()
  await page.getByRole('button', { name: '1 hour before' }).click()
  await expect(detail(page).getByRole('button', { name: '1 hour before + 1' })).toBeVisible()
  const saved = async () => (await app.tasks()).reminders.map((r) => r.minutes ?? r.at)
  await expect.poll(saved).toEqual([`${day(3)}T09:00`, 60])
  await detail(page).getByRole('button', { name: '1 hour before + 1' }).click()
  await page.getByRole('button', { name: 'Remove the reminder 1 hour before' }).click()
  await expect.poll(saved).toEqual([`${day(3)}T09:00`])
  await undo(page)
  await expect.poll(saved).toEqual([`${day(3)}T09:00`, 60])
})

situation('T64', 'The fifth task of the day: a cheer, a full ring, and a streak that starts', 'both', async ({ page, app }) => {
  app.done([0], 4)
  await app.task('Fifth thing', { due_date: day() })
  await open(page, 'today', 'Today')
  await expect(page.getByRole('link', { name: 'Your goal for today: 4 of 5 done' })).toBeVisible()
  await complete(page, 'Fifth thing')
  await expect(toast(page)).toContainText("1 task completed · That's your 5 for today 🎉")
  await page.getByRole('link', { name: 'Your goal for today: 5 of 5 done' }).click()
  await expect(heading(page, 'Completed')).toBeVisible()
  await expect(goals(page)).toContainText('5 of 5 ✓')
  await expect(goals(page)).toContainText('🔥 1 day in a row')
  await page.locator('.done-row').filter({ hasText: 'Fifth thing' }).getByRole('button', { name: 'Undo' }).click()
  await expect(goals(page)).toContainText('4 of 5')
  await expect(goals(page)).not.toContainText('in a row')
})

situation('T65', 'Five a day is too much: set my own goal, the streak follows, and Ann keeps hers', 'both', async ({ page, ann, app }) => {
  await app.people()
  const p = await app.project('Garden')
  app.done([1, 2, 3, 4, 5, 6, 7], 2, { project_id: p.id })
  app.done([1], 3, { by: ANN })
  await open(page, 'completed', 'Completed')
  await expect(goals(page)).toContainText('0 of 5')
  await expect(goals(page).getByText('No streak yet').first()).toBeVisible()
  await goals(page).getByRole('button', { name: 'Goals and reminders' }).click()
  const box = page.getByRole('dialog', { name: 'Goals and reminders' })
  await box.getByLabel('Tasks a day').fill('2')
  await box.getByLabel('Tasks a week').fill('0')
  await box.getByRole('button', { name: 'Save' }).click()
  await expect(goals(page)).toContainText('0 of 2')
  await expect(goals(page)).toContainText('🔥 7 days in a row')
  // Each day says what it was, also without a mouse.
  await expect(goals(page).getByRole('list', { name: 'Last 7 days' }).getByRole('listitem').nth(5)).toHaveAccessibleName(/: 2 done \(Garden 2\)$/)
  await open(ann, 'today', 'Today')
  await expect(ann.getByRole('link', { name: 'Your goal for today: 0 of 5 done' })).toBeVisible()
  // No goal at all.
  await page.goto('/tasks/completed?goals=1')
  await expect(box.getByLabel('Tasks a day')).toHaveValue('2')
  await box.getByLabel('Tasks a day').fill('0')
  await box.getByRole('button', { name: 'Save' }).click()
  await expect(goals(page)).toContainText('0 done')
  await open(page, 'today', 'Today')
  await expect(page.getByRole('link', { name: /Your goal for today/ })).toHaveCount(0)
})

situation('T66', 'Look for something finished months ago', 'computer', async ({ page, app }) => {
  app.done(Array.from({ length: 110 }, (_, i) => i + 1), 3)
  await app.send('post', '/tasks/settings', { daily_goal: 3, days_off: 0 })
  await open(page, 'completed', 'Completed')
  await expect(page.getByText('Thing 100.0')).toBeVisible()
  await expect(page.getByText('Thing 105.0')).toHaveCount(0)
  await expect(goals(page)).toContainText('🔥 110 days in a row')
  await page.getByRole('button', { name: 'Show older' }).click()
  await expect(page.getByText('Thing 105.0')).toBeVisible()
  await expect(page.getByText('Thing 110.0')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Show older' })).toHaveCount(0)
})

situation('T67', 'Five things at nine o’clock: one message, not five', 'both', async ({ page, app }) => {
  for (const n of ['Feed the cat', 'Take vitamins', 'Start the laundry', 'Water the ferns', 'Air the room']) await app.task(n, { due_date: day(1), due_time: '09:00' })
  await page.clock.install({ time: new Date(`${day(1)}T08:59:30`) })
  await open(page, 'inbox', 'Inbox')
  await page.clock.runFor(60_000)
  await expect(toast(page)).toContainText('5 tasks: Feed the cat, Take vitamins and 3 more')
  await toast(page).getByRole('button', { name: 'Show' }).click()
  await expect(heading(page, 'Today')).toBeVisible()
  await expect(page.locator('.task-row')).toHaveCount(5)
})

// ---- the second round ----

const openTask = async (page: Page, name: string) => {
  await row(page, name).first().click()
  await expect(detail(page)).toBeVisible()
}
const later = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10)
/** Press, hold and drag with a finger. */
async function fingerDrag(page: Page, from: Locator, to: Locator, at = 0.5) {
  const [a, b] = [(await from.boundingBox())!, (await to.boundingBox())!]
  const touch = await page.context().newCDPSession(page)
  const x = Math.round(a.x + 150)
  const [y0, y1] = [a.y + a.height / 2, b.y + b.height * at]
  const point = (y: number) => [{ x, y: Math.round(y) }]
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point(y0) })
  await page.waitForTimeout(600)
  for (let i = 1; i <= 10; i++) await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: point(y0 + ((y1 - y0) * i) / 10) })
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
}

situation('T68', 'Type "#" and pick the project from a list instead of spelling it out', 'both', async ({ page, app, isMobile }) => {
  const garden = await app.project('Garden')
  await app.project('Groceries')
  await app.project('Home')
  await open(page, 'inbox', 'Inbox')
  const box = await openQuickAdd(page, isMobile)
  const name = box.getByLabel('Task name')
  await name.pressSequentially('Buy mulch #g')
  const offered = box.getByRole('listbox').getByRole('option')
  await expect(offered).toHaveCount(2)
  await offered.filter({ hasText: 'Garden' }).click()
  await expect(name).toHaveValue('Buy mulch #Garden ')
  await name.pressSequentially('tomorrow')
  await box.getByRole('button', { name: 'Add task' }).click()
  await expect.poll(async () => (await app.tasks()).tasks[0]).toMatchObject({ content: 'Buy mulch', project_id: garden.id, due_date: day(1) })
})

situation('T69', 'There is no project Camping yet: make it while adding the task', 'both', async ({ page, app, isMobile }) => {
  await open(page, 'inbox', 'Inbox')
  const box = await openQuickAdd(page, isMobile)
  await box.getByLabel('Task name').pressSequentially('Tent stakes #Camping')
  await box.getByRole('listbox').getByRole('option', { name: /Create.*Camping/ }).click()
  await box.getByRole('button', { name: 'Add task' }).click()
  await expect.poll(async () => (await app.tasks()).projects.map((p) => p.name)).toEqual(['Camping'])
  const { tasks, projects } = await app.tasks()
  expect(tasks[0]).toMatchObject({ content: 'Tent stakes', project_id: projects[0].id })
})

situation('T70', 'Painting is part of the kitchen job: make it a sub-task of the one above, and take it out again', 'both', async ({ page, app }) => {
  const kitchen = await app.task('Kitchen')
  await app.task('Paint the walls')
  await open(page, 'inbox', 'Inbox')
  await openTask(page, 'Paint the walls')
  await detail(page).getByRole('button', { name: 'More actions' }).click()
  await detail(page).getByRole('button', { name: 'Make it a sub-task of “Kitchen”' }).click()
  const parent = async () => (await app.tasks()).tasks.find((t) => t.content === 'Paint the walls')!.parent_id
  await expect.poll(parent).toBe(kitchen.id)
  await detail(page).getByRole('button', { name: 'More actions' }).click()
  await detail(page).getByRole('button', { name: 'Move it out of “Kitchen”' }).click()
  await expect.poll(parent).toBeNull()
})

situation('T71', 'Both of us check off the trash at the same moment: it moves one week, not two', 'both', async ({ page, ann, app }) => {
  const tue = nextWeekday(2)
  await app.task('Take out trash', { due_date: tue, due_string: 'every tuesday', recurrence: { freq: 'week', interval: 1, weekdays: [2] } })
  await Promise.all([open(page, 'inbox', 'Inbox'), open(ann, 'inbox', 'Inbox')])
  await Promise.all([complete(page, 'Take out trash'), complete(ann, 'Take out trash')])
  const due = async () => (await app.tasks()).tasks[0].due_date
  await expect.poll(due).toBe(later(tue, 7))
  // Once both have been saved it's still one week.
  await page.waitForTimeout(800)
  expect(await due()).toBe(later(tue, 7))
  await Promise.all([page, ann].map(async (p) => {
    await comeBack(p)
    await expect(toast(p).filter({ hasText: "Couldn't" })).toHaveCount(0)
  }))
})

situation('T72', 'Ann deletes the project Will is adding to: the task is not lost', 'both', async ({ page, app }) => {
  const p = await app.project('Garage sale')
  await open(page, `projects/${p.id}`, 'Garage sale')
  await page.getByRole('main').getByRole('button', { name: 'Add task' }).first().click()
  await page.getByLabel('Task name').fill('Print signs')
  await app.send('delete', `/tasks/projects/${p.id}`, undefined, ANN)
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await app.tasks()).tasks.map((t) => [t.content, t.project_id])).toEqual([['Print signs', null]])
  await open(page, 'inbox', 'Inbox')
  await expect(row(page, 'Print signs')).toBeVisible()
})

situation('T73', 'Open a task, type "tomorrow 3pm" behind its name, and that is when it is', 'both', async ({ page, app }) => {
  await app.task('Call the bank')
  await open(page, 'inbox', 'Inbox')
  await openTask(page, 'Call the bank')
  const name = detail(page).getByLabel('Task name')
  await name.click()
  await name.press('End')
  await name.pressSequentially(' tomorrow 3pm')
  await expect(detail(page).locator('.detected')).toContainText('Tomorrow 3 PM')
  await name.press('Enter')
  await expect.poll(async () => (await app.tasks()).tasks[0]).toMatchObject({ content: 'Call the bank', due_date: day(1), due_time: '15:00' })
  // Words that are really part of the name can stay.
  await name.click()
  await name.press('End')
  await name.pressSequentially(' about friday')
  await detail(page).getByRole('button', { name: 'Not a date' }).click()
  await name.press('Enter')
  await expect.poll(async () => (await app.tasks()).tasks[0]).toMatchObject({ content: 'Call the bank about friday', due_date: day(1) })
})

situation('T74', 'Checking off groceries fast with a thumb: a double tap never takes the next one too', 'phone', async ({ page, app }) => {
  for (const n of ['Milk', 'Eggs', 'Bread', 'Butter']) await app.task(n)
  await open(page, 'inbox', 'Inbox')
  const at = (await row(page, 'Milk').getByRole('button', { name: 'Complete task' }).boundingBox())!
  const tap = () => page.touchscreen.tap(at.x + at.width / 2, at.y + at.height / 2)
  await tap()
  await tap()
  await expect(row(page, 'Milk')).toHaveCount(0)
  await page.waitForTimeout(800)
  await expect(page.locator('.task-content')).toHaveText(['Eggs', 'Bread', 'Butter'])
  // Taking a moment, the next tap does check off the next one.
  await tap()
  await expect(page.locator('.task-content')).toHaveText(['Bread', 'Butter'])
})

situation('T75', 'Three hundred tasks: the list opens, and checking one off is still quick', 'both', async ({ page, app }) => {
  const names = Array.from({ length: 300 }, (_, i) => `Thing number ${i + 1}`)
  while (names.length) await Promise.all(names.splice(0, 25).map((n) => app.task(n, { due_date: day() })))
  await open(page, 'today', 'Today')
  await expect(page.locator('.task-row')).toHaveCount(300)
  const began = Date.now()
  await complete(page, 'Thing number 150')
  await expect(page.locator('.task-row')).toHaveCount(299)
  expect(Date.now() - began).toBeLessThan(2500)
})

situation('T76', 'Midnight passes with the app open: tomorrow is today now', 'both', async ({ page, app }) => {
  await app.task('Water the tree', { due_date: day(1) })
  await page.clock.install({ time: new Date(`${day()}T23:58:00`) })
  await open(page, 'today', 'Today')
  await expect(row(page, 'Water the tree')).toHaveCount(0)
  await page.clock.runFor(5 * 60_000)
  await expect(row(page, 'Water the tree')).toBeVisible()
  await expect(row(page, 'Water the tree')).toContainText('Today')
})

situation('T77', 'Delete a label that a saved filter uses: the filter says what is missing', 'computer', async ({ page, app }) => {
  const [label, filter] = [id('l'), id('f')]
  await app.send('post', '/tasks/labels', { id: label, name: 'errand' })
  await app.send('post', '/tasks/filters', { id: filter, name: 'Out and about', query: '@errand & today' })
  await app.task('Post office', { due_date: day(), labels: [label] })
  await open(page, `filters/${filter}`, 'Out and about')
  await expect(row(page, 'Post office')).toBeVisible()
  await app.send('delete', `/tasks/labels/${label}`, undefined, ANN)
  await comeBack(page)
  await expect(page.getByRole('main')).toContainText(/no label.*errand/i)
})

situation('T78', 'On the phone, drag a task into another section with a finger', 'phone', async ({ page, app }) => {
  const p = await app.project('Move house')
  const [before, after] = [id('s'), id('s')]
  await app.send('post', '/tasks/sections', { id: before, project_id: p.id, name: 'Before', position: 1 })
  await app.send('post', '/tasks/sections', { id: after, project_id: p.id, name: 'After', position: 2 })
  await app.task('Rent a truck', { project_id: p.id, section_id: before })
  await app.task('Change the locks', { project_id: p.id, section_id: before })
  await open(page, `projects/${p.id}`, 'Move house')
  await fingerDrag(page, row(page, 'Change the locks'), page.getByRole('region', { name: 'After' }))
  await expect.poll(async () => (await app.tasks()).tasks.find((t) => t.content === 'Change the locks')!.section_id).toBe(after)
})

situation('T79', 'Send Ann a link to a task: it opens on hers, and says so when it has been deleted', 'both', async ({ ann, app }) => {
  const t = await app.task('Pick a paint color')
  await ann.goto(`/tasks/task/${t.id}`)
  await expect(detail(ann).getByLabel('Task name')).toHaveValue('Pick a paint color')
  await app.send('delete', `/tasks/items/${t.id}`)
  await ann.goto(`/tasks/task/${t.id}`)
  await expect(ann.getByRole('main').or(ann.getByRole('status')).first()).toBeVisible()
  await expect(ann.locator('body')).toContainText(/deleted|isn.t there|not found/i)
})

situation('T80', 'Antibiotics every day at 8am for 10 days: after the tenth they stop by themselves', 'both', async ({ page, app, isMobile }) => {
  await open(page, 'today', 'Today')
  await quickAdd(page, 'Antibiotics every day at 8am for 10 days', isMobile)
  await expect.poll(async () => (await app.tasks()).tasks.length).toBe(1)
  const t = (await app.tasks()).tasks[0] as { id: string; content: string; due_time: string; due_date: string; recurrence: { until: string } }
  expect(t).toMatchObject({ content: 'Antibiotics', due_time: '08:00' })
  expect(later(t.due_date, 9)).toBe(t.recurrence.until)
  // On the last day, checking it off finishes it.
  await app.send('patch', `/tasks/items/${t.id}`, { due_date: t.recurrence.until })
  await open(page, 'inbox', 'Inbox')
  await complete(page, 'Antibiotics')
  await expect(row(page, 'Antibiotics')).toHaveCount(0)
  await expect.poll(async () => !!(await app.tasks()).tasks[0].completed_at).toBe(true)
})

situation('T81', 'Write five steps one after another, just Enter in between', 'both', async ({ page, app }) => {
  await app.task('Birthday party')
  await open(page, 'inbox', 'Inbox')
  await openTask(page, 'Birthday party')
  await detail(page).getByRole('button', { name: 'Add sub-task' }).click()
  const steps = ['Cake', 'Balloons', 'Candles', 'Invite everyone', 'Clean up']
  for (const s of steps) {
    await page.keyboard.type(s)
    await page.keyboard.press('Enter')
  }
  await expect(detail(page).locator('.subtasks .task-content')).toHaveText(steps)
  await expect.poll(async () => (await app.tasks()).tasks.filter((t) => t.parent_id).length).toBe(5)
})

situation('T82', 'What did Ann get done this week? See only hers in Completed', 'both', async ({ page, app }) => {
  await app.people()
  app.done([0, 1], 2, { by: ANN })
  app.done([0], 3, { by: WILL })
  await open(page, 'completed', 'Completed')
  await expect(page.locator('.done-row')).toHaveCount(7)
  await page.getByLabel('Who').selectOption({ label: 'Ann tester' })
  await expect(page.locator('.done-row')).toHaveCount(4)
})

situation('T83', 'It rains: put mowing off a week from the phone without opening it', 'both', async ({ page, app }) => {
  await app.task('Mow the lawn', { due_date: day(), due_string: 'every 2 weeks', recurrence: { freq: 'week', interval: 2 } })
  await open(page, 'today', 'Today')
  await row(page, 'Mow the lawn').getByRole('button', { name: 'Set date' }).click()
  await page.getByPlaceholder(/Type a date/).fill('in 1 week')
  await page.keyboard.press('Enter')
  await expect(row(page, 'Mow the lawn')).toHaveCount(0)
  await expect.poll(async () => (await app.tasks()).tasks[0]).toMatchObject({ due_date: day(7), due_string: 'every 2 weeks' })
})

situation('T84', 'A "+2" or a "#1" that means nothing special stays in the name', 'both', async ({ page, app, isMobile }) => {
  await app.project('Garden')
  await open(page, 'inbox', 'Inbox')
  const box = await openQuickAdd(page, isMobile)
  await box.getByLabel('Task name').pressSequentially('Tickets for us +2 to the #1 show we agreed on')
  await expect(box).toContainText('No person “2”, so it stays in the name')
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await app.tasks()).tasks.map((t) => t.content)).toEqual(['Tickets for us +2 to the #1 show we agreed on'])
})

situation('T85', 'Open a task and add "#Garden @errand p1" behind its name', 'both', async ({ page, app }) => {
  const garden = await app.project('Garden')
  await app.task('Pick up mulch', { due_date: day(2) })
  await open(page, 'inbox', 'Inbox')
  await openTask(page, 'Pick up mulch')
  const name = detail(page).getByLabel('Task name')
  await name.click()
  await name.press('End')
  await name.pressSequentially(' #gar')
  await detail(page).getByRole('listbox').getByRole('option', { name: 'Garden' }).click()
  await name.pressSequentially('@errand p1')
  await expect(detail(page).locator('.detected')).toHaveText(['Garden', '@errand', 'Priority 1'])
  await name.press('Enter')
  await expect(name).toHaveValue('Pick up mulch')
  await expect.poll(async () => (await app.tasks()).tasks[0]).toMatchObject({ content: 'Pick up mulch', project_id: garden.id, priority: 1, due_date: day(2) })
  const { tasks, labels } = await app.tasks()
  expect(labels.map((l) => l.name)).toEqual(['errand'])
  expect(tasks[0].labels).toEqual([labels[0].id])
})

situation('T86', 'Typed "#Garden", then picked Home from the list after all', 'computer', async ({ page, app }) => {
  await app.project('Garden')
  const home = await app.project('Home')
  await open(page, 'inbox', 'Inbox')
  const box = await openQuickAdd(page, false)
  const name = box.getByLabel('Task name')
  await name.fill('Fix the gate #Garden tomorrow')
  await box.getByLabel('Project').selectOption({ label: '# Home' })
  await expect(name).toHaveValue('Fix the gate tomorrow')
  await box.getByRole('button', { name: 'Add task' }).click()
  await expect.poll(async () => (await app.tasks()).tasks[0]).toMatchObject({ content: 'Fix the gate', project_id: home.id, due_date: day(1) })
})

situation('T87', 'Fix a typo in "Monday newsletter": the word and the date stay as they are', 'both', async ({ page, app }) => {
  await app.task('Monday newsleter', { due_date: day(3), due_time: '09:00' })
  await open(page, 'inbox', 'Inbox')
  await openTask(page, 'Monday newsleter')
  const name = detail(page).getByLabel('Task name')
  await name.click()
  await name.press('End')
  await name.press('ArrowLeft')
  await name.press('ArrowLeft')
  await name.pressSequentially('t')
  await expect(detail(page).locator('.detected')).toHaveCount(0)
  await name.press('Enter')
  await expect.poll(async () => (await app.tasks()).tasks[0]).toMatchObject({ content: 'Monday newsletter', due_date: day(3), due_time: '09:00' })
})

situation('T88', 'Straight from the list, make a task a sub-task of the one above it, and undo that', 'computer', async ({ page, app }) => {
  const paint = await app.task('Paint the fence')
  await app.task('Buy brushes')
  await open(page, 'inbox', 'Inbox')
  const menu = async (name: string) => {
    await row(page, name).last().hover()
    await page.getByRole('button', { name: `Options for ${name}` }).click()
  }
  await menu('Buy brushes')
  await page.getByRole('button', { name: 'Make it a sub-task of “Paint the fence”' }).click()
  const parent = async () => (await app.tasks()).tasks.find((t) => t.content === 'Buy brushes')!.parent_id
  await expect.poll(parent).toBe(paint.id)
  await expect(toast(page)).toContainText('Now a sub-task of “Paint the fence”')
  await undo(page)
  await expect.poll(parent).toBeNull()
  // The first one has nothing above it.
  await menu('Paint the fence')
  await expect(page.getByRole('button', { name: 'Duplicate' })).toBeVisible()
  await expect(page.getByRole('button', { name: /Make it a sub-task/ })).toHaveCount(0)
})

situation('T89', 'Without the mouse: "#g", arrow down, Enter picks Groceries, Enter again adds the task', 'computer', async ({ page, app }) => {
  await app.project('Garden')
  const groceries = await app.project('Groceries')
  await open(page, 'inbox', 'Inbox')
  await page.keyboard.press('q')
  await page.keyboard.type('Oat milk #g')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  const name = page.getByRole('dialog', { name: 'Quick add' }).getByLabel('Task name')
  await expect(name).toHaveValue('Oat milk #Groceries ')
  // Escape puts the list away and keeps what's typed.
  await page.keyboard.type('@')
  await page.keyboard.press('Backspace')
  await page.keyboard.type('#')
  await expect(page.getByRole('listbox')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('listbox')).toHaveCount(0)
  await expect(name).toHaveValue('Oat milk #Groceries #')
  await page.keyboard.press('Backspace')
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await app.tasks()).tasks[0]).toMatchObject({ content: 'Oat milk', project_id: groceries.id })
})

// ---------- third round ----------

/** Swipe over something with a finger: to the right (1) or to the left (-1). */
async function swipe(page: Page, on: Locator, way: 1 | -1) {
  const b = (await on.boundingBox())!
  const touch = await page.context().newCDPSession(page)
  const [x, y] = [b.x + b.width / 2, b.y + b.height / 2]
  const point = (dx: number) => [{ x: Math.round(x + dx), y: Math.round(y) }]
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point(0) })
  for (let i = 1; i <= 8; i++) await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: point(way * i * 18) })
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
}

situation('T90', 'Rent on the 31st: a month without one gets its last day, and the 31st comes back after that', 'computer', async ({ page, app }) => {
  await app.task('Pay the rent', { due_date: '2027-01-31', due_string: 'every 31st', recurrence: { freq: 'month', interval: 1, monthDay: 31 } })
  await open(page, 'inbox', 'Inbox')
  for (const next of ['2027-02-28', '2027-03-31', '2027-04-30']) {
    await complete(page, 'Pay the rent')
    await expect.poll(async () => (await app.tasks()).tasks[0].due_date).toBe(next)
    await page.waitForTimeout(400)
  }
})

situation('T91', 'The painting moves to another project, and its steps move along', 'both', async ({ page, app }) => {
  const [spring, summer] = [await app.project('Spring'), await app.project('Summer')]
  const paint = await app.task('Paint the fence', { project_id: spring.id })
  const buy = await app.task('Buy paint', { project_id: spring.id, parent_id: paint.id })
  await app.task('Pick a color', { project_id: spring.id, parent_id: buy.id })
  await open(page, `projects/${spring.id}`, 'Spring')
  await row(page, 'Paint the fence').first().locator('.task-main').first().click()
  await detail(page).getByLabel('Project').selectOption({ label: '# Summer' })
  await expect.poll(async () => (await app.tasks()).tasks.map((t) => t.project_id)).toEqual([summer.id, summer.id, summer.id])
  await open(page, `projects/${summer.id}`, 'Summer')
  await expect(row(page, 'Pick a color').last()).toBeVisible()
})

situation('T92', 'In Upcoming, drag the dentist from tomorrow to the day after', 'computer', async ({ page, app }) => {
  await app.task('Dentist', { due_date: day(1), due_time: '09:00' })
  await app.task('Haircut', { due_date: day(2) })
  await open(page, 'upcoming', 'Upcoming')
  await drag(page, row(page, 'Dentist'), row(page, 'Haircut'), 0.9)
  await expect.poll(async () => (await app.tasks()).tasks.find((t) => t.content === 'Dentist')).toMatchObject({ due_date: day(2), due_time: '09:00' })
  await expect(row(page, 'Dentist')).toBeVisible()
})

situation('T93', 'A typo in a comment: fix it, delete another one by mistake, and Undo', 'both', async ({ page, app }) => {
  const t = await app.task('Fix dishwasher', { due_date: day() })
  for (const text of ['Part arives Friday', 'Call the store first']) await app.send('post', '/tasks/comments', { id: id('cm'), task_id: t.id, text })
  await open(page, 'today', 'Today')
  await row(page, 'Fix dishwasher').locator('.task-main').click()
  const comments = detail(page).locator('.comment')
  await comments.filter({ hasText: 'arives' }).getByRole('button', { name: 'Edit' }).click()
  await detail(page).getByLabel('Edit comment').fill('Part arrives Friday')
  await detail(page).locator('.comment').getByRole('button', { name: 'Save' }).click()
  await expect(comments.first()).toContainText('Part arrives Friday')
  await comments.filter({ hasText: 'Call the store' }).getByRole('button', { name: 'Delete' }).click()
  await expect(comments).toHaveCount(1)
  await undo(page)
  await expect(comments).toHaveCount(2)
})

situation('T94', 'What did the plumber say? Open a finished task and read its notes and comments', 'both', async ({ page, app }) => {
  const t = await app.task('Call the plumber', { description: 'Kitchen sink, left side' })
  await app.send('post', '/tasks/comments', { id: id('cm'), task_id: t.id, text: 'Needs a new gasket, about $40' })
  await app.send('post', `/tasks/items/${t.id}/complete`, { completion_id: id('c') })
  await open(page, 'completed', 'Completed')
  await page.getByText('Call the plumber').click()
  await expect(detail(page)).toContainText('Needs a new gasket')
  await expect(detail(page).getByLabel('Description')).toHaveValue('Kitchen sink, left side')
})

situation('T95', 'Pasted 120 lines and wanted only one: Undo takes all of them back', 'computer', async ({ page, app }) => {
  await open(page, 'inbox', 'Inbox')
  const box = await openQuickAdd(page, false)
  await box.getByLabel('Task name').evaluate((el) => {
    const data = new DataTransfer()
    data.setData('text/plain', Array.from({ length: 120 }, (_, i) => `Thing number ${i + 1} of the list`).join('\n'))
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  })
  await page.getByRole('button', { name: 'Add 120 tasks' }).click()
  await expect.poll(async () => (await app.tasks()).tasks.length, { timeout: 15_000 }).toBe(120)
  await undo(page)
  await expect.poll(async () => (await app.tasks()).tasks.length, { timeout: 15_000 }).toBe(0)
})

situation('T96', 'A whole email pasted into the name of a task: nothing of it is lost', 'computer', async ({ page, app }) => {
  const email = Array.from({ length: 150 }, (_, i) => `sentence ${i} about the claim.`).join(' ')
  await open(page, 'inbox', 'Inbox')
  await quickAdd(page, email, false)
  await expect.poll(async () => (await app.tasks()).tasks[0]?.description).toBe(email)
  expect((await app.tasks()).tasks[0].content).toMatch(/^sentence 0 about the claim\. .*…$/)
})

situation('T97', 'Will checks off the whole job while Ann adds a step to it: her step is not lost', 'both', async ({ page, ann, app }) => {
  const t = await app.task('Clean the garage')
  await Promise.all([open(page, 'inbox', 'Inbox'), open(ann, 'inbox', 'Inbox')])
  await row(ann, 'Clean the garage').locator('.task-main').click()
  await detail(ann).getByRole('button', { name: /Add sub-task/ }).click()
  await detail(ann).getByLabel('Task name').last().fill('Take the old paint away')
  await app.send('post', `/tasks/items/${t.id}/complete`, { completion_id: id('c') })
  await ann.keyboard.press('Enter')
  await expect.poll(async () => (await app.tasks()).tasks.some((x) => x.content === 'Take the old paint away')).toBe(true)
  await open(page, 'inbox', 'Inbox')
  await expect(row(page, 'Take the old paint away')).toBeVisible()
})

situation('T98', 'Typed only "tomorrow" and pressed Enter: it asks for a name instead of making an empty task', 'both', async ({ page, app, isMobile }) => {
  await open(page, 'inbox', 'Inbox')
  const box = await openQuickAdd(page, isMobile)
  await box.getByLabel('Task name').fill('tomorrow')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(300)
  const names = (await app.tasks()).tasks.map((t) => t.content)
  expect(names.filter((n) => !n)).toEqual([])
  if (!names.length) await expect(box).toBeVisible()
})

situation('T99', 'Every weekday: check it off on Friday and it is Monday', 'computer', async ({ page, app }) => {
  const fri = nextWeekday(5)
  await app.task('Pack lunches', { due_date: fri, due_string: 'every weekday', recurrence: { freq: 'week', interval: 1, weekdays: [1, 2, 3, 4, 5] } })
  await open(page, 'inbox', 'Inbox')
  await complete(page, 'Pack lunches')
  await expect.poll(async () => weekdayName((await app.tasks()).tasks[0].due_date as string)).toBe('Monday')
})

situation('T100', 'Swipe a task to the right to check it off, and to the left to pick its date', 'phone', async ({ page, app }) => {
  await app.task('Water the plants', { due_date: day() })
  await app.task('Call mom', { due_date: day() })
  await open(page, 'today', 'Today')
  await swipe(page, row(page, 'Water the plants'), 1)
  await expect.poll(async () => (await app.tasks()).completions.length).toBe(1)
  await expect(row(page, 'Water the plants')).toHaveCount(0)
  await swipe(page, row(page, 'Call mom'), -1)
  await page.getByRole('button', { name: /^Tomorrow/ }).click()
  await expect.poll(async () => (await app.tasks()).tasks.find((t) => t.content === 'Call mom')!.due_date).toBe(day(1))
})

situation('T101', 'Ann finishes the task Will has open', 'both', async ({ page, app }) => {
  const t = await app.task('Order the cake', { due_date: day() })
  await open(page, 'today', 'Today')
  await row(page, 'Order the cake').locator('.task-main').click()
  await expect(detail(page)).toBeVisible()
  await app.send('post', `/tasks/items/${t.id}/complete`, { completion_id: id('c') }, ANN)
  await comeBack(page)
  await expect(page.getByText('Nothing due today').or(detail(page).getByText(/Done|Completed/))).toBeVisible()
  // Checking it off again doesn't count it twice.
  expect((await app.tasks()).completions.length).toBe(1)
})

situation('T102', '"@Errand" with a capital is the same label as "@errand"', 'both', async ({ page, app, isMobile }) => {
  await open(page, 'inbox', 'Inbox')
  await quickAdd(page, 'Post office @errand', isMobile)
  await expect.poll(async () => (await app.tasks()).labels.length).toBe(1)
  await quickAdd(page, 'Dry cleaning @Errand', isMobile)
  await expect.poll(async () => (await app.tasks()).tasks.length).toBe(2)
  const { labels, tasks } = await app.tasks()
  expect(labels.map((l) => l.name)).toEqual(['errand'])
  expect(tasks.map((t) => t.labels)).toEqual([[labels[0].id], [labels[0].id]])
})

situation('T103', 'Emptied the name of a project by accident: it keeps its old name', 'both', async ({ page, app }) => {
  const p = await app.project('Garden')
  await open(page, `projects/${p.id}`, 'Garden')
  await page.getByRole('button', { name: 'Project options' }).first().click()
  await page.getByRole('button', { name: /^Edit/ }).click()
  const box = page.getByRole('dialog').last()
  await box.getByLabel('Name').fill('   ')
  await expect(box.getByRole('button', { name: 'Save' })).toBeDisabled()
  expect((await app.tasks()).projects.map((x) => x.name)).toEqual(['Garden'])
})

situation('T104', 'In two stores with one list: both check off, and everything is gone on both phones', 'both', async ({ page, ann, app }) => {
  const p = await app.project('Groceries')
  for (const n of ['Milk', 'Eggs', 'Bread', 'Apples', 'Rice', 'Soap']) await app.task(n, { project_id: p.id })
  await Promise.all([page, ann].map((x) => open(x, `projects/${p.id}`, 'Groceries')))
  await Promise.all(
    ([[page, ['Milk', 'Bread', 'Rice']], [ann, ['Eggs', 'Apples', 'Soap']]] as const).map(async ([x, names]) => {
      for (const n of names) await complete(x, n)
    }),
  )
  await expect.poll(async () => (await app.tasks()).completions.length).toBe(6)
  await Promise.all([comeBack(page), comeBack(ann)])
  for (const x of [page, ann]) await expect(x.locator('.task-content')).toHaveCount(0)
})

situation('T105', 'No signal: add a task, fix its name, add a step and check that off; all of it is there afterwards', 'both', async ({ page, app }) => {
  await open(page, 'inbox', 'Inbox')
  await page.route('**/api/**', (r) => r.abort())
  await page.getByRole('main').getByRole('button', { name: 'Add task' }).first().click()
  await page.getByLabel('Task name').fill('Fix the gat')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await row(page, 'Fix the gat').locator('.task-main').click()
  await detail(page).getByLabel('Task name').first().fill('Fix the gate')
  await detail(page).getByRole('button', { name: /Add sub-task/ }).click()
  await detail(page).getByLabel('Task name').last().fill('Buy hinges')
  await page.keyboard.press('Enter')
  await detail(page).getByRole('listitem').filter({ hasText: 'Buy hinges' }).getByRole('button', { name: 'Complete task' }).click()
  await page.unroute('**/api/**')
  await expect.poll(async () => (await app.tasks()).tasks.map((t) => [t.content, !!t.completed_at]), { timeout: 15_000 }).toEqual([['Fix the gate', false], ['Buy hinges', true]])
})

situation('T106', 'A sub-task that is due today shows in Today, with what it belongs to', 'both', async ({ page, app }) => {
  const t = await app.task('Birthday party')
  await app.task('Order the cake', { parent_id: t.id, due_date: day() })
  await open(page, 'today', 'Today')
  await expect(row(page, 'Order the cake')).toContainText('Birthday party')
})

situation('T107', 'Added from Today without a date: a message says it went to the Inbox, and opens it', 'both', async ({ page, app, isMobile }) => {
  await app.task('Buy stamps', { due_date: day() })
  await open(page, 'today', 'Today')
  await quickAdd(page, 'Call the vet', isMobile)
  await expect(toast(page)).toContainText('Added to Inbox')
  await toast(page).getByRole('button', { name: 'Open' }).click()
  await expect(detail(page).getByLabel('Task name').first()).toHaveValue('Call the vet')
  await detail(page).getByRole('button', { name: 'Close' }).click()
  await expect(detail(page)).toHaveCount(0)
  // One that lands on the page needs no message.
  await quickAdd(page, 'Feed the cat today', isMobile)
  await expect(row(page, 'Feed the cat')).toBeVisible()
  await page.waitForTimeout(300)
  await expect(page.getByText(/^Added to/)).toHaveCount(0)
})

situation('T108', 'Pressed next to Quick add by accident: what was typed is still there', 'both', async ({ page, app, isMobile }) => {
  await open(page, 'inbox', 'Inbox')
  const box = await openQuickAdd(page, isMobile)
  await box.getByLabel('Task name').fill('Ask about the roof warranty')
  await page.mouse.click(5, 5)
  await page.getByRole('alertdialog', { name: 'Close without saving?' }).getByRole('button', { name: 'Keep editing' }).click()
  await expect(box.getByLabel('Task name')).toHaveValue('Ask about the roof warranty')
  await box.getByRole('button', { name: 'Add task' }).click()
  await expect(box).toHaveCount(0)
  await expect.poll(async () => (await app.tasks()).tasks.map((t) => t.content)).toEqual(['Ask about the roof warranty'])
})

situation('T109', 'The cake is not ordered after all: open that finished step again, and the party is back too', 'both', async ({ page, app }) => {
  const party = await app.task('Birthday party')
  const cake = await app.task('Order the cake', { parent_id: party.id })
  await app.task('Send the cards', { parent_id: party.id })
  await app.send('post', `/tasks/items/${cake.id}/complete`, { completion_id: id('c') })
  await app.send('post', `/tasks/items/${party.id}/complete`, { completion_id: id('c') })
  await open(page, 'completed', 'Completed')
  await page.getByRole('button', { name: 'Birthday party' }).click()
  await detail(page).getByRole('button', { name: 'Show 2 completed' }).click()
  // This one was finished along with the party, without being checked off itself.
  await row(detail(page), 'Send the cards').getByRole('button', { name: 'Mark not done' }).click()
  await expect(detail(page).getByRole('button', { name: /1 completed/ })).toBeVisible()
  await expect.poll(async () => (await app.tasks()).tasks.filter((t) => t.completed_at).map((t) => t.content)).toEqual(['Order the cake'])
  await open(page, 'inbox', 'Inbox')
  await expect(row(page, 'Birthday party').first()).toBeVisible()
  await expect(row(page, 'Send the cards').last()).toBeVisible()
})
