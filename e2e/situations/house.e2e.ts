import { ANN, comeBack, day, expect, id, month, situation, type App, type Page } from '../app'
import { book, txn } from './book'

type Row = Record<string, unknown> & { id: string }
/** Save one made-up House row and hand it back. */
async function add(app: App, kind: string, row: Record<string, unknown>, as?: string) {
  const r = { id: id(kind), ...row } as Row
  await app.send('post', `/house/${kind}`, r, as)
  return r
}
const house = (app: App) => app.send('get', '/house') as unknown as Promise<Record<string, Row[]>>
const sheet = (page: Page) => page.getByRole('dialog').last()
const save = (page: Page) => sheet(page).getByRole('button', { name: 'Save' }).click()
const undo = (page: Page) => page.getByRole('status').getByRole('button', { name: 'Undo' }).click()
/** Delete what's in the open window. */
const deleteOpen = (page: Page) => sheet(page).getByRole('button', { name: 'Delete', exact: true }).click()

situation('H1', 'Put the drill in the garage today, ask where it is next month', 'both', async ({ page, app }) => {
  await add(app, 'places', { name: 'Garage', kind: 'room' })
  await page.goto('/house/things')
  await page.getByPlaceholder(/Add a thing/).fill('Cordless drill')
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: /Cordless drill/ }).click()
  await sheet(page).getByLabel('Place').selectOption({ label: 'Garage' })
  await sheet(page).getByLabel('Category').selectOption({ label: 'Tools' })
  await sheet(page).getByLabel('Notes').fill('Second shelf, blue case')
  await save(page)
  await page.getByPlaceholder('Search things').fill('drill')
  await expect(page.locator('.hs-list')).toContainText('Garage')
  await expect.poll(async () => (await house(app)).items[0]).toMatchObject({ category_id: 'cat-tools', notes: 'Second shelf, blue case' })
})

situation('H2', 'Move the ornament bin to the attic and what is in it moves too', 'both', async ({ page, app }) => {
  const garage = await add(app, 'places', { name: 'Garage' })
  await add(app, 'places', { name: 'Attic' })
  const bin = await add(app, 'items', { name: 'Red bin', place_id: garage.id })
  await add(app, 'items', { name: 'Ornaments', in_item_id: bin.id })
  await page.goto('/house/things')
  await page.getByRole('button', { name: /^Red bin/ }).click()
  await sheet(page).getByLabel('Place').selectOption({ label: 'Attic' })
  await save(page)
  await expect(page.getByRole('listitem').filter({ hasText: 'Ornaments' })).toContainText('Attic › in Red bin')
})

situation('H3', 'Two boxes can never end up inside each other', 'computer', async ({ page, app }) => {
  const big = await add(app, 'items', { name: 'Big box' })
  await add(app, 'items', { name: 'Small box', in_item_id: big.id })
  await page.goto('/house/things')
  await page.getByRole('button', { name: /^Big box/ }).click()
  await expect(sheet(page).getByLabel('Inside (bin or box)').getByRole('option', { name: 'Small box' })).toHaveCount(0)
  const r = await app.request.patch(`/api/house/items/${big.id}`, { data: { in_item_id: (await house(app)).items.find((i) => i.name === 'Small box')!.id } })
  expect(r.status()).toBe(400)
})

situation('H4', 'What paint did we use in the living room?', 'both', async ({ page, app }) => {
  await add(app, 'places', { name: 'Living room' })
  await page.goto('/house/info')
  await page.getByRole('button', { name: '+ Add fact' }).click()
  await sheet(page).getByLabel('Kind').selectOption({ label: 'Sizes and parts' })
  await sheet(page).getByLabel('What').fill('Wall paint')
  await sheet(page).getByLabel('Answer').fill('Made-Up Gray 7029, eggshell')
  await sheet(page).getByLabel(/Where/).selectOption({ label: 'Living room' })
  await save(page)
  await expect(page.getByRole('main')).toContainText('Made-Up Gray 7029')
  await page.goto('/house')
  await page.getByPlaceholder(/Ask or tell me/).fill('living room paint')
  await expect(page.locator('.hs-hits')).toContainText('Made-Up Gray 7029')
})

situation('H5', 'Water everywhere: call the plumber with one tap', 'both', async ({ page, app }) => {
  await add(app, 'contacts', { name: 'Pat Plumber', trade: 'Plumber', phone: '(555) 010-1234', email: 'pat@plumber.example' })
  await page.goto('/house/contractors')
  await expect(page.getByRole('main').getByRole('link', { name: /555\) 010-1234|Call/ }).first()).toHaveAttribute('href', 'tel:5550101234')
  await expect(page.getByRole('main').getByRole('link', { name: /pat@plumber|Email/ }).first()).toHaveAttribute('href', 'mailto:pat@plumber.example')
})

situation('H6', 'What did the dishwasher repair really cost against the quote?', 'both', async ({ page, app }) => {
  await app.budget(book({ txns: [txn(day(), 285, 'Pat Plumber', 's-ele')] }))
  await page.goto('/house/jobs')
  await page.getByRole('button', { name: '+ Add' }).click()
  await sheet(page).getByLabel('What').fill('Dishwasher leak')
  await sheet(page).getByLabel('Quote').fill('300')
  await save(page)
  await page.getByRole('button', { name: /Dishwasher leak/ }).click()
  await page.getByRole('button', { name: /Link a Budget transaction/ }).click()
  await page.getByRole('dialog').last().getByRole('button', { name: /Pat Plumber/ }).click()
  await expect(sheet(page)).toContainText('$285')
  await save(page)
  await expect(page.getByRole('listitem').filter({ hasText: 'Dishwasher leak' })).toContainText(/\$285\s*of \$300/)
})

situation('H7', 'Set up "Replace HVAC filter every 3 months" and see it come up in Tasks', 'both', async ({ page, app }) => {
  await page.goto('/house/maintenance')
  await page.getByRole('button', { name: 'Replace HVAC filter' }).click()
  await save(page)
  await expect(page.getByRole('listitem').filter({ hasText: 'Replace HVAC filter' })).toContainText('every 3 months')
  await expect.poll(async () => (await app.tasks()).tasks.map((t) => t.content)).toEqual(['Replace HVAC filter'])
  await page.goto('/tasks/search?q=hvac')
  await expect(page.getByRole('main')).toContainText('Replace HVAC filter')
})

/** Maintenance that is due today, as the page itself saves it. */
const chore = (app: App, name: string, more: Record<string, unknown> = {}) =>
  add(app, 'maintenance', { name, schedule: { due_date: day(), due_string: 'every 3 months', recurrence: { freq: 'month', interval: 3 } }, ...more })

situation('H8', 'Changed the filter: check it off right on the Maintenance page', 'both', async ({ page, app }) => {
  await chore(app, 'Replace HVAC filter')
  await page.goto('/house/maintenance')
  const row = page.getByRole('listitem').filter({ hasText: 'Replace HVAC filter' })
  await row.getByRole('button', { name: /Done|Mark done/ }).click()
  await expect(row).toContainText(/last done today/i)
  await expect.poll(async () => String((await app.tasks()).tasks[0].due_date) > day(80)).toBe(true)
})

situation('H9', 'Someone deleted the chore in Tasks: Maintenance says it has no reminder and lets you set one', 'computer', async ({ page, app }) => {
  await chore(app, 'Clean gutters')
  const task = (await app.tasks()).tasks[0]
  await app.send('delete', `/tasks/items/${task.id}`)
  await page.goto('/house/maintenance')
  const row = page.getByRole('listitem').filter({ hasText: 'Clean gutters' })
  await expect(row).toContainText('No schedule')
  await row.getByRole('button', { name: /Clean gutters/ }).click()
  await sheet(page).getByLabel('How often').fill('every oct 15')
  await save(page)
  await expect.poll(async () => (await app.tasks()).tasks.map((t) => t.content)).toEqual(['Clean gutters'])
  await expect(row).toContainText(/oct 15/i)
})

situation('H10', 'Log the electric bill in Budget and see it on Utilities', 'both', async ({ page, app }) => {
  await app.budget(book({ txns: [txn(day(), 142.5, 'Electric bill', 's-ele')] }))
  await page.goto('/house/utilities')
  await page.getByRole('button', { name: '+ Add' }).click()
  await sheet(page).getByLabel('Company').fill('Made-Up Power Co')
  await sheet(page).getByLabel('Budget category for its bills').selectOption({ label: 'Electric' })
  await save(page)
  await expect(page.getByRole('row').filter({ hasText: 'Made-Up Power Co' })).toContainText('$142.50')
})

situation('H11', 'The guest room becomes the nursery: remove the room, keep the things', 'both', async ({ page, app }) => {
  const room = await add(app, 'places', { name: 'Guest room' })
  await add(app, 'items', { name: 'Air mattress', place_id: room.id })
  await page.goto('/house/things')
  await page.getByRole('button', { name: 'Edit Guest room' }).click()
  await deleteOpen(page)
  await expect(page.getByRole('listitem').filter({ hasText: 'Air mattress' })).toContainText('Place unknown')
  await expect.poll(async () => (await house(app)).places.length).toBe(0)
})

situation('H12', 'Add a room from a phone without hunting for the button', 'phone', async ({ page, app }) => {
  for (let i = 1; i <= 14; i++) await add(app, 'places', { name: `Room ${i}`, position: i })
  await page.goto('/house/things')
  const button = page.getByRole('button', { name: '+ Room' })
  await expect(button).toBeInViewport({ ratio: 1 })
  await button.click()
  await sheet(page).getByLabel('Name').fill('Nursery')
  await save(page)
  await expect.poll(async () => (await house(app)).places.some((p) => p.name === 'Nursery')).toBe(true)
})

situation('H13', 'Tapped outside the window by accident: what you typed is not lost', 'both', async ({ page }) => {
  await page.goto('/house/contractors')
  await page.getByRole('button', { name: '+ Add' }).click()
  await sheet(page).getByLabel('Name').fill('Ellis Electric')
  await sheet(page).getByLabel('Notes').fill('Came recommended by the neighbors')
  await page.mouse.click(5, 90)
  const ask = page.getByRole('alertdialog')
  if (await ask.count()) await ask.getByRole('button', { name: /Keep/ }).click()
  await expect(page.getByRole('dialog').getByLabel('Name')).toHaveValue('Ellis Electric')
  await expect(page.getByRole('dialog').getByLabel('Notes')).toHaveValue('Came recommended by the neighbors')
})

situation('H14', 'Rename a category from "Decor" to "Holiday decorations"', 'both', async ({ page, app }) => {
  try {
    await add(app, 'items', { name: 'Wreath', category_id: 'cat-decor' })
    await page.goto('/house/things')
    await page.getByRole('button', { name: 'Categories' }).click()
    await sheet(page).getByRole('textbox', { name: 'Decor', exact: true }).fill('Holiday decorations')
    await sheet(page).getByRole('button', { name: /Save|Done|Close/ }).click()
    await expect(page.getByRole('listitem').filter({ hasText: 'Wreath' })).toContainText('Holiday decorations')
    await expect.poll(async () => (await house(app)).categories.find((c) => c.id === 'cat-decor')?.name).toBe('Holiday decorations')
  } finally {
    app.sql("UPDATE house_categories SET name = 'Decor' WHERE id = 'cat-decor'")
  }
})

situation('H15', 'A website typed without https still opens', 'both', async ({ page, app }) => {
  await add(app, 'contacts', { name: 'Ellis Electric', website: 'ellis-electric.example/book' })
  await page.goto('/house/contractors')
  await expect(page.getByRole('main').getByRole('link', { name: /ellis-electric|Website/ })).toHaveAttribute('href', 'https://ellis-electric.example/book')
})

situation('H16', 'Fixed the faucet at 9:30 at night: the finished date is today, not tomorrow', 'both', async ({ page, app }) => {
  await page.clock.setFixedTime(new Date(`${day()}T21:30:00`))
  await page.goto('/house/jobs')
  await page.getByRole('button', { name: '+ Add' }).click()
  await sheet(page).getByLabel('What').fill('Kitchen faucet drip')
  await save(page)
  await expect.poll(async () => (await house(app)).jobs[0]?.done_on).toBe(day())
})

situation('H17', 'Both of us putting things away at the same time: nothing is lost', 'both', async ({ page, ann, app }) => {
  await app.people()
  await Promise.all([page.goto('/house/things'), ann.goto('/house/things')])
  for (const [p, things] of [[page, ['Ladder', 'Hose', 'Rake']], [ann, ['Stroller', 'Crib', 'Baby bath']]] as const)
    for (const t of things) {
      await p.getByPlaceholder(/Add a thing/).fill(t)
      await p.keyboard.press('Enter')
    }
  await expect.poll(async () => (await house(app)).items.length).toBe(6)
  await page.reload()
  await expect(page.locator('.hs-list').getByRole('listitem')).toHaveCount(6)
  await page.getByRole('button', { name: /Crib/ }).click()
  await expect(sheet(page)).toContainText('Added by Ann')
  expect((await house(app)).items.filter((i) => i.created_by === ANN).length).toBe(3)
})

situation('H18', 'Asking when the assistant is not set up says so plainly and keeps the question', 'both', async ({ page, app }) => {
  const garage = await add(app, 'places', { name: 'Garage' })
  await add(app, 'items', { name: 'Ladder', place_id: garage.id })
  await page.goto('/house')
  await page.getByPlaceholder(/Ask or tell me/).fill('ladder')
  await expect(page.locator('.hs-hits')).toContainText('Garage')
  await page.getByRole('button', { name: 'Send' }).click()
  await expect(page.locator('.hs-chat')).toContainText('ladder')
  await expect(page.locator('.hs-msg.error')).toContainText(/key|set up|turned on/i)
})

situation('H19', 'Odd amounts: 24 batteries, none left, and a typo of minus three', 'computer', async ({ page, app }) => {
  await add(app, 'items', { name: 'AA batteries', quantity: 24 })
  await page.goto('/house/things')
  const row = page.getByRole('listitem').filter({ hasText: 'AA batteries' })
  await expect(row).toContainText('×24')
  await row.getByRole('button').first().click()
  await sheet(page).getByLabel('How many').fill('0')
  await save(page)
  await expect(row).toContainText(/×0|none left/i)
  await row.getByRole('button').first().click()
  await sheet(page).getByLabel('How many').fill('-3')
  await save(page)
  await expect.poll(async () => Number((await house(app)).items[0].quantity) >= 0).toBe(true)
})

situation('H20', 'Deleted the furnace filter size by mistake: Undo', 'both', async ({ page, app }) => {
  await add(app, 'facts', { topic: 'filter', label: 'Furnace filter', value: '16x25x1' })
  await page.goto('/house/info')
  await page.getByText('Furnace filter').click()
  await sheet(page).getByRole('button', { name: 'Delete' }).click()
  const really = page.getByRole('alertdialog')
  if (await really.count()) await really.getByRole('button', { name: /Delete/ }).click()
  await expect(page.getByText('16x25x1')).toHaveCount(0)
  await undo(page)
  await expect(page.getByText('16x25x1')).toBeVisible()
  await expect.poll(async () => (await house(app)).facts.map((f) => f.value)).toEqual(['16x25x1'])
})

situation('H21', 'Checked off the gutters in Tasks: Maintenance shows it the next time you look', 'both', async ({ page, app }) => {
  await chore(app, 'Clean gutters')
  await page.goto('/house/maintenance')
  const row = page.getByRole('listitem').filter({ hasText: 'Clean gutters' })
  await expect(row).toContainText('not done yet')
  const task = (await app.tasks()).tasks[0]
  await app.send('post', `/tasks/items/${task.id}/complete`, { completion_id: id('c'), next_due: { date: day(92), time: null } }, ANN)
  await comeBack(page)
  await expect(row).toContainText('last done')
})

situation('H22', 'Is the roof repair still under warranty?', 'both', async ({ page, app }) => {
  await add(app, 'jobs', { kind: 'repair', title: 'Roof leak', status: 'done', done_on: day(-30), warranty_until: day(300) })
  await add(app, 'jobs', { kind: 'repair', title: 'Old gutter fix', status: 'done', done_on: day(-800), warranty_until: day(-70) })
  await page.goto('/house/jobs')
  await expect(page.getByRole('listitem').filter({ hasText: 'Roof leak' })).toContainText(/warranty (to|until)/i)
  await expect(page.getByRole('listitem').filter({ hasText: 'Old gutter fix' })).toContainText(/warranty (ended|expired)/i)
  await expect(page.getByRole('main')).not.toContainText(month())
})

situation('H23', 'Deleted the garage by mistake: Undo puts the shelf, the bin and everything back', 'both', async ({ page, app }) => {
  const garage = await add(app, 'places', { name: 'Garage' })
  const shelf = await add(app, 'places', { name: 'Tool shelf', kind: 'spot', parent_id: garage.id })
  const bin = await add(app, 'items', { name: 'Red bin', place_id: shelf.id })
  await add(app, 'items', { name: 'Tent', in_item_id: bin.id })
  await add(app, 'items', { name: 'Mower', place_id: garage.id })
  await page.goto('/house/things')
  const row = (name: string) => page.locator('.hs-list').getByRole('listitem').filter({ hasText: name })
  await page.getByRole('button', { name: 'Edit Garage' }).click()
  await deleteOpen(page)
  await expect(row('Mower')).toContainText('Place unknown')
  await expect(row('Tent')).toContainText('Tool shelf › in Red bin')
  await undo(page)
  await expect(row('Mower')).toContainText('Garage')
  await expect(row('Tent')).toContainText('Garage › Tool shelf › in Red bin')
  await page.reload()
  await expect(row('Tent')).toContainText('Garage › Tool shelf › in Red bin')
})

situation('H24', 'Both of us fixing the same plumber at once: the phone number and the note are both kept', 'both', async ({ page, ann, app }) => {
  await add(app, 'contacts', { name: 'Pat Plumber', phone: '555-0100' })
  for (const p of [page, ann]) {
    await p.goto('/house/contractors')
    await p.getByRole('button', { name: /Pat Plumber/ }).click()
  }
  await sheet(page).getByLabel('Phone').fill('555-0199')
  await sheet(ann).getByLabel('Notes').fill('Nice, but always late')
  await save(page)
  await save(ann)
  await expect.poll(async () => (await house(app)).contacts[0]).toMatchObject({ phone: '555-0199', notes: 'Nice, but always late' })
})

situation('H25', 'Deleted a contractor last week and need them after all', 'both', async ({ page, app }) => {
  const pat = await add(app, 'contacts', { name: 'Pat Plumber', phone: '555-0100' })
  await app.send('delete', `/house/contacts/${pat.id}`, undefined, ANN)
  await page.goto('/house/contractors')
  await expect(page.getByRole('main')).toContainText('No contractors yet')
  await page.getByRole('link', { name: /Recently deleted/ }).click()
  await page.getByRole('listitem').filter({ hasText: 'Pat Plumber' }).getByRole('button', { name: 'Bring back' }).click()
  await expect(page.getByRole('main')).toContainText('Nothing deleted lately')
  await page.goBack()
  await expect(page.getByRole('link', { name: /555-0100/ })).toBeVisible()
})

situation('H26', 'Packing the Christmas bin: list what goes in it without leaving its window', 'both', async ({ page, app }) => {
  const attic = await add(app, 'places', { name: 'Attic' })
  await add(app, 'items', { name: 'Christmas bin', place_id: attic.id })
  await page.goto('/house/things')
  await page.getByRole('button', { name: /^Christmas bin/ }).click()
  for (const t of ['Lights', 'Stockings', 'Wreath']) {
    await sheet(page).getByPlaceholder(/Add something in/).fill(t)
    await page.keyboard.press('Enter')
  }
  await save(page)
  await expect(page.getByRole('listitem').filter({ hasText: 'Stockings' })).toContainText('Attic › in Christmas bin')
  await expect(page.getByRole('listitem').filter({ hasText: 'Christmas bin' }).first()).toContainText('3 inside')
  await expect.poll(async () => (await house(app)).items.filter((i) => i.in_item_id).length).toBe(3)
})

situation('H27', '"Where is the drill?" typed as a question finds it before the assistant answers', 'both', async ({ page, app }) => {
  const garage = await add(app, 'places', { name: 'Garage' })
  await add(app, 'items', { name: 'Cordless drill', place_id: garage.id })
  await page.goto('/house')
  await page.getByPlaceholder(/Ask or tell me/).fill('Where is the drill?')
  await page.locator('.hs-hits').getByRole('link', { name: /Cordless drill.*Garage/ }).click()
  await expect(sheet(page).getByLabel('Name')).toHaveValue('Cordless drill')
})

situation('H28', 'The gutters are somebody else\'s job now: take the reminder off, keep the history', 'computer', async ({ page, app }) => {
  await chore(app, 'Clean gutters')
  await page.goto('/house/maintenance')
  const row = page.getByRole('listitem').filter({ hasText: 'Clean gutters' })
  await row.getByRole('button', { name: /Done/ }).click()
  await expect(row).toContainText('last done today')
  await row.getByRole('button', { name: /^Clean gutters/ }).click()
  await sheet(page).getByLabel('How often').fill('')
  await save(page)
  await expect(row).toContainText('No schedule · last done today')
  await expect(row.getByRole('button', { name: /Done/ })).toHaveCount(0)
  await expect.poll(async () => (await app.tasks()).tasks.length).toBe(0)
})

// ---- the second round ----

const job = (page: Page, title: string) => page.getByRole('button', { name: new RegExp(`^${title}`) })

situation('H29', 'The new roof was paid in two parts: the project shows what it cost in all', 'both', async ({ page, app }) => {
  await app.budget(book({ txns: [txn(day(-20), 3000, 'Made-Up Roofing deposit', 'b-gen'), txn(day(-2), 4500, 'Made-Up Roofing final', 'b-gen')] }))
  await add(app, 'jobs', { kind: 'project', title: 'New roof', status: 'in_progress', budget_cents: 800000 })
  await page.goto('/house/jobs')
  await job(page, 'New roof').click()
  for (const part of ['deposit', 'final']) {
    await sheet(page).getByRole('button', { name: '+ Link a Budget transaction' }).click()
    await sheet(page).getByPlaceholder('Search description or category').fill(part)
    await sheet(page).getByRole('button', { name: new RegExp(part) }).click()
  }
  await expect(sheet(page)).toContainText('$7,500')
  await page.keyboard.press('Escape')
  await expect(job(page, 'New roof')).toContainText('$7,500')
  await expect(job(page, 'New roof')).toContainText('of $8,000')
})

situation('H30', "The plumber's bill is corrected in Budget: the repair shows the new cost, and nothing once it's deleted", 'both', async ({ page, app }) => {
  const bill = txn(day(-3), 180, 'Pat Plumber', 'b-gen')
  await app.budget(book({ txns: [bill] }))
  const j = await add(app, 'jobs', { kind: 'repair', title: 'Leaking sink', status: 'done', done_on: day(-3) })
  await app.send('post', `/house/jobs/${j.id}/txns`, { txn_id: bill.id })
  await page.goto('/house/jobs')
  await expect(job(page, 'Leaking sink')).toContainText('$180')
  await app.send('patch', `/budget/txns/${bill.id}`, { patch: { amount: 210 } }, ANN)
  await comeBack(page)
  await expect(job(page, 'Leaking sink')).toContainText('$210')
  await app.send('post', '/budget/txns/delete', { ids: [bill.id] }, ANN)
  await comeBack(page)
  await expect(job(page, 'Leaking sink')).not.toContainText('$')
})

situation('H31', 'Just bought a mower: put it on the list with what it cost', 'both', async ({ page, app }) => {
  await app.budget(book({ txns: [txn(day(-1), 329, 'Mower World', 'b-gen')] }))
  await page.goto('/house/things')
  await page.getByPlaceholder(/Add a thing/).fill('Lawn mower')
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: /^Lawn mower/ }).click()
  await sheet(page).getByRole('button', { name: 'Link a Budget purchase' }).click()
  await sheet(page).getByPlaceholder('Search description or category').fill('mower')
  await sheet(page).getByRole('button', { name: /Mower World/ }).click()
  await expect(sheet(page)).toContainText('$329')
  await save(page)
  await expect.poll(async () => (await house(app)).items[0].budget_txn_id).toBeTruthy()
  await page.getByRole('button', { name: /^Lawn mower/ }).click()
  await expect(sheet(page)).toContainText('Mower World · $329')
})

situation('H32', 'Changed the filter three weeks late: the next one is three months from today', 'both', async ({ page, app }) => {
  const schedule = { due_date: day(-21), due_string: 'every! 3 months', recurrence: { freq: 'month', interval: 3, fromCompletion: true } }
  await add(app, 'maintenance', { name: 'Replace HVAC filter', schedule })
  await page.goto('/house/maintenance')
  await page.getByRole('button', { name: 'Done: Replace HVAC filter' }).click()
  const today = new Date(`${day()}T12:00`)
  const last = new Date(today.getFullYear(), today.getMonth() + 4, 0).getDate()
  const next = new Date(today.getFullYear(), today.getMonth() + 3, Math.min(today.getDate(), last))
  const words = next.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  await expect(page.getByRole('listitem').filter({ hasText: 'Replace HVAC filter' })).toContainText(words)
  await expect(page.getByRole('listitem').filter({ hasText: 'Replace HVAC filter' })).toContainText('last done today')
})

situation('H33', 'The electrician retired: delete the contact, and the old repair still says who did it', 'both', async ({ page, app }) => {
  const c = await add(app, 'contacts', { name: 'Eli Electric', trade: 'Electrician', phone: '555-0100' })
  await add(app, 'jobs', { kind: 'repair', title: 'New outlet', status: 'done', done_on: day(-100), contact_id: c.id })
  await page.goto('/house/contractors')
  await page.getByRole('button', { name: /Eli Electric/ }).first().click()
  await deleteOpen(page)
  await page.goto('/house/jobs')
  await expect(job(page, 'New outlet')).toContainText('Eli Electric')
})

situation('H34', 'What is in the attic? One tap shows it, also what is in the bins up there', 'both', async ({ page, app }) => {
  const attic = await add(app, 'places', { name: 'Attic' })
  const shelf = await add(app, 'places', { name: 'Left shelf', parent_id: attic.id, kind: 'spot' })
  const bin = await add(app, 'items', { name: 'Blue bin', place_id: shelf.id })
  await add(app, 'items', { name: 'Ski boots', in_item_id: bin.id })
  await add(app, 'items', { name: 'Toaster' })
  await page.goto('/house/things')
  await page.getByRole('button', { name: /Attic$/ }).first().click()
  await expect(page.locator('.hs-list')).toContainText('Ski boots')
  await expect(page.locator('.hs-list')).toContainText('Blue bin')
  await expect(page.locator('.hs-list')).not.toContainText('Toaster')
})

situation('H35', 'Threw out the broken bin: what was in it is still on the list, in the same place', 'both', async ({ page, app }) => {
  const garage = await add(app, 'places', { name: 'Garage' })
  const bin = await add(app, 'items', { name: 'Cracked bin', place_id: garage.id })
  await add(app, 'items', { name: 'Extension cord', in_item_id: bin.id })
  await page.goto('/house/things')
  await page.getByRole('button', { name: /^Cracked bin/ }).click()
  await deleteOpen(page)
  const cord = page.getByRole('listitem').filter({ hasText: 'Extension cord' })
  await expect(cord).toContainText('Garage')
  await expect(cord).not.toContainText('Cracked bin')
  await page.reload()
  await expect(cord).toContainText('Garage')
})

// ---------- third round ----------

situation('H36', 'Adding the kitchen a second time: it says there already is one', 'both', async ({ page, app }) => {
  await add(app, 'places', { name: 'Kitchen' })
  await page.goto('/house/things')
  await page.getByRole('button', { name: '+ Room' }).click()
  await sheet(page).getByLabel('Name').fill('kitchen')
  await expect(sheet(page)).toContainText(/already.*Kitchen/i)
})

situation('H37', 'Tap Garage and add three things in a row: all of them are in the garage', 'both', async ({ page, app }) => {
  const garage = await add(app, 'places', { name: 'Garage' })
  await page.goto('/house/things')
  await page.getByRole('button', { name: /Garage$/ }).first().click()
  for (const n of ['Rake', 'Shovel', 'Hose']) {
    await page.getByPlaceholder(/Add a thing/).fill(n)
    await page.keyboard.press('Enter')
  }
  await expect.poll(async () => (await house(app)).items.map((i) => [i.name, i.place_id]).sort()).toEqual([['Hose', garage.id], ['Rake', garage.id], ['Shovel', garage.id]])
})

situation('H38', '"Where are the batteries?" finds the AA battery box, and "shelves" the shelf', 'both', async ({ page, app }) => {
  const garage = await add(app, 'places', { name: 'Garage' })
  await add(app, 'items', { name: 'AA battery box', place_id: garage.id })
  await add(app, 'items', { name: 'Wire shelf', place_id: garage.id })
  await page.goto('/house')
  for (const [asked, found] of [['Where are the batteries?', 'AA battery box'], ['shelves', 'Wire shelf']] as const) {
    await page.getByRole('main').getByRole('textbox').first().fill(asked)
    await expect(page.getByRole('main'), asked).toContainText(found)
  }
})

situation('H39', 'Typed "cafe" without the accent: it still finds the café table', 'both', async ({ page, app }) => {
  await add(app, 'items', { name: 'Café table' })
  await page.goto('/house/things')
  await page.getByPlaceholder('Search things').fill('cafe')
  await expect(page.locator('.hs-list')).toContainText('Café table')
})

situation('H40', 'Deleted a category nobody needs: the things in it stay', 'both', async ({ page, app }) => {
  const c = await add(app, 'categories', { name: 'Camping' })
  try {
    await add(app, 'items', { name: 'Tent', category_id: c.id })
    await page.goto('/house/things')
    await page.getByRole('button', { name: 'Categories' }).click()
    await sheet(page).getByRole('button', { name: /(Delete|Remove) Camping/ }).click()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('listitem').filter({ hasText: 'Tent' })).toBeVisible()
    await expect.poll(async () => (await house(app)).items[0].category_id).toBeNull()
  } finally {
    app.sql('DELETE FROM house_categories WHERE id = ?', c.id)
  }
})

situation('H41', 'A schedule it cannot read, "when it breaks": it says so and nothing typed is lost', 'both', async ({ page, app }) => {
  await page.goto('/house/maintenance')
  await page.getByRole('button', { name: /^\+ Add/ }).first().click()
  await sheet(page).getByLabel('What').fill('Sharpen the mower blade')
  await sheet(page).getByLabel('How often').fill('when it breaks')
  await expect(sheet(page)).toContainText(/can't read|don't understand|doesn't understand|try/i)
  await expect(sheet(page).getByLabel('What')).toHaveValue('Sharpen the mower blade')
})

situation('H42', 'From the dishwasher to what was repaired on it', 'both', async ({ page, app }) => {
  const washer = await add(app, 'items', { name: 'Dishwasher' })
  await add(app, 'jobs', { kind: 'repair', title: 'Replaced the pump', status: 'done', done_on: day(-30), item_id: washer.id })
  await page.goto('/house/things')
  await page.getByRole('button', { name: /^Dishwasher/ }).click()
  await expect(sheet(page)).toContainText('Replaced the pump')
})

situation('H43', 'Paint notes with several lines stay on several lines', 'both', async ({ page, app }) => {
  const text = 'Walls: Made-Up Gray\nTrim: Snow\nFrom the store on Main'
  await add(app, 'facts', { topic: 'other', label: 'Living room paint', value: 'Two colors', notes: text })
  await page.goto('/house/info')
  await page.getByRole('main').getByText('Living room paint').click()
  await expect(sheet(page).getByLabel('Notes')).toHaveValue(text)
})

situation('H44', 'The furnace filter in the basement: its reminder is under Basement in Chores and scheduled tidy', 'both', async ({ page, app }) => {
  const chores = await app.project('Chores and scheduled tidy')
  await app.send('post', '/tasks/sections', { id: id('s'), project_id: chores.id, name: 'Basement', position: 1 })
  await add(app, 'places', { name: 'Basement', kind: 'room' })
  await page.goto('/house/maintenance')
  await page.getByRole('button', { name: 'Replace HVAC filter' }).click()
  await sheet(page).getByLabel('Where').selectOption({ label: 'Basement' })
  await save(page)
  await expect(page.getByRole('listitem').filter({ hasText: 'Replace HVAC filter' })).toContainText('Basement')
  await page.getByRole('main').getByRole('link', { name: 'Chores and scheduled tidy' }).click()
  await expect(page.getByRole('main')).toContainText('Replace HVAC filter')
  const d = await app.tasks()
  expect(d.sections.find((s) => s.id === d.tasks[0].section_id)?.name).toBe('Basement')
})

situation('H45', 'What is left to do around the house: to-dos from Tasks show with the repairs, and get checked off there', 'both', async ({ page, app }) => {
  const todos = await app.project('Projects and To dos')
  const s = id('s')
  await app.send('post', '/tasks/sections', { id: s, project_id: todos.id, name: 'Outside', position: 1 })
  await app.task('Fix the gate latch', { project_id: todos.id, section_id: s, due_date: day() })
  await app.task('Hang the mirror', { project_id: todos.id })
  await add(app, 'jobs', { kind: 'project', title: 'Repaint the den', status: 'planned' })
  await page.goto('/house/jobs')
  const list = page.getByRole('region', { name: 'Projects and To dos' })
  await expect(list.getByRole('listitem').filter({ hasText: 'Fix the gate latch' })).toContainText(/Outside.*Today/)
  await expect(page.getByRole('main')).toContainText('Repaint the den')
  await list.getByRole('button', { name: 'Done: Hang the mirror' }).click()
  await expect(list).not.toContainText('Hang the mirror')
  await expect.poll(() => app.sql("SELECT completed_at FROM tasks WHERE content = 'Hang the mirror'")[0].completed_at).toBeTruthy()
  await page.getByRole('button', { name: 'Repairs', exact: true }).click()
  await expect(list).toHaveCount(0)
  await page.getByRole('button', { name: 'All', exact: true }).click()
  await list.getByRole('link', { name: /Fix the gate latch/ }).click()
  await expect(page).toHaveURL(new RegExp(`/tasks/projects/${todos.id}`))
  await expect(page.getByRole('main')).toContainText('Fix the gate latch')
})
