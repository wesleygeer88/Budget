import { ANN, day, expect, id, situation, WILL, type App, type Page } from '../app'

const player = (page: Page) => page.locator('.rt-player')
const stepName = (page: Page) => player(page).locator('.rt-step-name')
const done = (page: Page) => player(page).getByRole('button', { name: '✓ Done' }).click()
const finished = (page: Page) => page.getByRole('dialog', { name: 'Routine finished' })
const start = (page: Page) => page.getByRole('button', { name: '▶ Start' }).first().click()
type Step = { id: string; name: string; duration_sec: number; notes?: string }

/** A made-up routine every day; steps are [name, seconds, notes?]. */
async function routine(app: App, name: string, steps: [string, number, string?][], more: Record<string, unknown> = {}) {
  const r = { id: id('r'), name, emoji: '⭐', color: 'green', position: Date.now(), days_mask: 127, remind: false, owner: null, ...more }
  const list: Step[] = steps.map(([n, sec, notes]) => ({ id: id('s'), name: n, duration_sec: sec, ...(notes ? { notes } : {}) }))
  await app.send('post', '/routines/routines', { ...r, steps: list.map((s, i) => ({ emoji: '•', position: i + 1, ...s })) })
  return { ...r, steps: list }
}
/** One finished run on a day, where every step took `took` seconds. */
async function ran(app: App, r: Awaited<ReturnType<typeof routine>>, date: string, took = 60, as = WILL) {
  const at = new Date(`${date}T08:00:00`).toISOString()
  await app.send(
    'post',
    '/routines/runs',
    {
      id: id('run'), routine_id: r.id, routine_name: r.name, routine_emoji: r.emoji, local_date: date, started_at: at, finished_at: at, status: 'done',
      steps: r.steps.map((s) => ({ id: id('rs'), step_id: s.id, name: s.name, emoji: '', planned_sec: s.duration_sec, actual_sec: took, outcome: 'done', postponed: false })),
    },
    as,
  )
}
type Saved = { runs: { local_date: string; status: string; steps_done: number; steps_skipped: number; steps_total: number; routine_name: string; run_by: string }[]; routines: { id: string; name: string }[]; steps: Step[] }
const saved = (app: App) => app.send('get', '/routines') as unknown as Promise<Saved>
const nextDay = (wd: number) => Array.from({ length: 7 }, (_, i) => day(i)).find((d) => new Date(`${d}T12:00`).getDay() === wd)!

situation('R1', 'First routine: start from the morning template', 'both', async ({ page, app }) => {
  await page.goto('/routines')
  await page.getByRole('link', { name: 'New routine' }).last().click()
  await page.getByRole('button', { name: /Morning/ }).first().click()
  await expect(page.getByRole('heading', { name: 'Steps' })).toBeVisible()
  expect(await page.locator('.rt-step').count()).toBeGreaterThan(3)
  await expect.poll(async () => (await saved(app)).routines.length).toBe(1)
})

situation('R2', 'Build a bedtime routine for the baby from scratch', 'both', async ({ page, app }) => {
  await page.goto('/routines/new')
  await page.getByLabel('Routine name').fill('Baby bedtime')
  await page.getByRole('button', { name: 'Create' }).click()
  for (const [name, len] of [['Bath', '10'], ['Bottle', '7:30'], ['Song', '90s']]) {
    await page.getByLabel('New step name').fill(name)
    await page.locator('.rt-add').getByLabel('Length').fill(len)
    await page.getByRole('button', { name: 'Add', exact: true }).click()
  }
  await expect(page.locator('.rt-step')).toHaveCount(3)
  await expect.poll(async () => (await saved(app)).steps.map((s) => s.duration_sec)).toEqual([600, 450, 90])
})

situation('R3', 'Play a routine start to finish and see it counted as done', 'both', async ({ page, app }) => {
  await routine(app, 'Morning', [['Make bed', 60], ['Stretch', 120], ['Coffee', 300]])
  await page.goto('/routines')
  await start(page)
  for (const n of ['Make bed', 'Stretch', 'Coffee']) {
    await expect(stepName(page)).toContainText(n)
    await done(page)
  }
  await expect(finished(page)).toContainText('3/3')
  await finished(page).getByRole('button', { name: 'Close' }).click()
  await expect(page.locator('.rt-row')).toContainText('✓ Done')
  await expect.poll(async () => (await saved(app)).runs[0]).toMatchObject({ status: 'done', steps_done: 3, local_date: day() })
})

situation('R4', 'The coffee is not ready: do it later, skip one, and go back after a slip', 'both', async ({ page, app }) => {
  await routine(app, 'Morning', [['Coffee', 60], ['Stretch', 60], ['Journal', 60]])
  await page.goto('/routines')
  await start(page)
  await player(page).getByRole('button', { name: /Do later/ }).click()
  await expect(stepName(page)).toContainText('Stretch')
  await player(page).getByRole('button', { name: /Skip/ }).click()
  await expect(stepName(page)).toContainText('Journal')
  await player(page).getByRole('button', { name: /Back/ }).click()
  await expect(stepName(page)).toContainText('Stretch')
  await done(page)
  await done(page)
  await expect(stepName(page)).toContainText('Coffee')
  await done(page)
  await expect(finished(page)).toContainText('3/3')
})

situation('R5', 'A step runs long: it keeps counting and shows how far behind', 'both', async ({ page, app }) => {
  await page.clock.install({ time: new Date(`${day()}T07:00:00`) })
  await routine(app, 'Morning', [['Shower', 60], ['Dress', 60]])
  await page.goto('/routines')
  await start(page)
  await page.clock.fastForward(100_000)
  await expect(player(page).locator('.rt-time')).toHaveText(/^\+0:4\d$/)
  await expect(player(page)).toContainText('behind')
})

situation('R6', 'The baby cries mid-routine: pause, close the app, come back an hour later', 'both', async ({ page, app }) => {
  await page.clock.install({ time: new Date(`${day()}T07:00:00`) })
  await routine(app, 'Morning', [['Shower', 600], ['Dress', 60]])
  await page.goto('/routines')
  await start(page)
  await page.clock.fastForward(60_000)
  await player(page).getByRole('button', { name: /Pause/ }).click()
  await page.clock.fastForward(3_600_000)
  await page.reload()
  await expect(stepName(page)).toContainText('Shower')
  await expect(player(page).locator('.rt-time')).toHaveText(/^(9:00|8:59|8:58)$/)
  await expect(player(page)).toContainText('Paused')
})

situation('R7', 'While a routine plays, see every step at a glance and jump to one', 'both', async ({ page, app }) => {
  await routine(app, 'Reset', [['Dishes', 60], ['Laundry', 60], ['Trash', 60], ['Floors', 60]])
  await page.goto('/routines')
  await start(page)
  const later = player(page).locator('.rt-upnext')
  await expect(later).toContainText('Floors')
  await later.getByRole('button', { name: /Trash/ }).click()
  await expect(stepName(page)).toContainText('Trash')
  await done(page)
  await expect(stepName(page)).toContainText('Dishes')
})

situation('R8', 'A reminder comes up at the start time and waits for you, with a Start button', 'both', async ({ page, app }) => {
  await page.clock.install({ time: new Date(`${day()}T06:59:30`) })
  await routine(app, 'Vitamins', [['Take them', 60]], { start_time: '07:00', remind: true })
  await page.goto('/tasks/today')
  await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible()
  await page.clock.runFor(60_000)
  await expect(page.getByRole('status')).toContainText('Time for Vitamins')
  await page.getByRole('status').getByRole('button', { name: 'Start' }).click()
  await expect(stepName(page)).toContainText('Take them')
})

situation('R9', 'Five days in a row shows as a streak of 5', 'both', async ({ page, app }) => {
  const r = await routine(app, 'Walk', [['Walk', 600]])
  for (let i = 0; i < 5; i++) await ran(app, r, day(-i))
  await page.goto(`/routines/r/${r.id}`)
  await expect(page.locator('.rt-routine-stats')).toContainText('🔥 5')
})

situation('R10', 'Showers planned at 5 minutes really take 9: Stats says so and offers to fix the plan', 'both', async ({ page, app }) => {
  const r = await routine(app, 'Morning', [['Shower', 300]])
  for (let i = 1; i <= 3; i++) await ran(app, r, day(-i), 540)
  await page.goto(`/routines/stats?routine=${r.id}`)
  await expect(page.getByRole('row').filter({ hasText: 'Shower' })).toContainText('9m')
  await page.getByRole('button', { name: 'Use 9m' }).click()
  await expect.poll(async () => (await saved(app)).steps[0].duration_sec).toBe(540)
})

situation('R11', 'On a phone, Week opens with today in view', 'phone', async ({ page, app }) => {
  await page.clock.setFixedTime(new Date(`${nextDay(5)}T09:00:00`))
  await routine(app, 'Walk', [['Walk', 600]], { start_time: '09:00' })
  await page.goto('/routines/week')
  await expect(page.locator('.rt-week-day.today')).toBeInViewport({ ratio: 0.9 })
  await expect(page.locator('.rt-week-col.today .rt-block')).toBeInViewport({ ratio: 0.9 })
})

situation('R12', 'His and her morning routines both start at 6:30: Week shows them side by side', 'computer', async ({ page, app }) => {
  await app.people()
  await routine(app, 'Will morning', [['Up', 1800]], { start_time: '06:30', owner: WILL })
  await routine(app, 'Ann morning', [['Up', 1800]], { start_time: '06:30', owner: ANN })
  await page.goto('/routines/week')
  const blocks = page.locator('.rt-week-col.today .rt-block')
  await expect(blocks).toHaveCount(2)
  const [a, b] = [(await blocks.nth(0).boundingBox())!, (await blocks.nth(1).boundingBox())!]
  const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)
  const overlapY = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
  expect(overlapX > 1 && overlapY > 1).toBe(false)
})

situation('R13', 'A weekday routine stays quiet on Saturday', 'both', async ({ page, app }) => {
  await page.clock.setFixedTime(new Date(`${nextDay(6)}T09:00:00`))
  await routine(app, 'Work start', [['Plan the day', 300]], { days_mask: 0b0111110, start_time: '08:30' })
  await page.goto('/routines')
  await expect(page.getByText('Nothing is scheduled for today')).toBeVisible()
  await expect(page.getByText('Missed')).toHaveCount(0)
})

situation('R14', 'Both of us play the same routine at the same time and both runs count', 'both', async ({ page, ann, app }) => {
  await app.people()
  await routine(app, 'Evening tidy', [['Kitchen', 60], ['Living room', 60]])
  await Promise.all([page.goto('/routines'), ann.goto('/routines')])
  await Promise.all([start(page), start(ann)])
  for (const p of [page, ann]) {
    await done(p)
    await expect(stepName(p)).toContainText('Living room')
    await done(p)
    await expect(finished(p)).toContainText('2/2')
  }
  await expect.poll(async () => (await saved(app)).runs.map((r) => r.run_by).sort()).toEqual([ANN, WILL])
})

situation('R15', 'A reminder for another routine never throws away the one being played', 'both', async ({ page, app }) => {
  await page.clock.install({ time: new Date(`${day()}T06:59:30`) })
  await routine(app, 'Stretching', [['Neck', 600], ['Back', 600]], { position: 1 })
  await routine(app, 'Vitamins', [['Take them', 60]], { start_time: '07:00', remind: true, position: 2 })
  await page.goto('/routines')
  await page.clock.runFor(60_000)
  await expect(page.getByRole('status')).toContainText('Time for Vitamins')
  await page.locator('.rt-row').filter({ hasText: 'Stretching' }).locator('.rt-play').click()
  await expect(stepName(page)).toContainText('Neck')
  await done(page)
  const nudge = page.getByRole('status').getByRole('button', { name: 'Start' })
  if (await nudge.count()) await nudge.click()
  const ask = page.getByRole('alertdialog')
  if (await ask.count()) await ask.getByRole('button', { name: /Cancel|Keep/ }).click()
  await expect(stepName(page)).toContainText('Back')
})

situation('R16', 'Deleted the wrong routine: Undo brings it back with its steps and history', 'both', async ({ page, app }) => {
  const r = await routine(app, 'Workout', [['Warm up', 300], ['Weights', 1200]])
  await ran(app, r, day(-1))
  await page.goto(`/routines/r/${r.id}`)
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await page.locator('[role=dialog], [role=alertdialog]').getByRole('button', { name: 'Delete' }).click()
  await page.getByRole('status').getByRole('button', { name: 'Undo' }).click()
  await page.goto(`/routines/r/${r.id}`)
  await expect(page.locator('.rt-step')).toHaveCount(2)
  await expect(page.getByText('1/2 steps').or(page.getByText('2/2 steps'))).toBeVisible()
})

situation('R17', 'Copy the weekday morning routine to make a weekend one', 'both', async ({ page, app }) => {
  const r = await routine(app, 'Morning', [['Bed', 60], ['Coffee', 300]])
  await page.goto(`/routines/r/${r.id}`)
  await page.getByRole('button', { name: 'Duplicate' }).click()
  await expect(page.getByRole('button', { name: 'Morning (copy)' })).toBeVisible()
  await expect.poll(async () => (await saved(app)).steps.length).toBe(4)
})

situation('R18', 'Stopping halfway: save what got done, or throw it away', 'both', async ({ page, app }) => {
  await routine(app, 'Reset', [['Dishes', 60], ['Laundry', 60]])
  await page.goto('/routines')
  await start(page)
  await done(page)
  await player(page).getByRole('button', { name: 'End' }).click()
  await page.getByRole('button', { name: 'Save and end' }).click()
  await expect(finished(page)).toContainText('1/2')
  await finished(page).getByRole('button', { name: 'Close' }).click()
  await expect.poll(async () => (await saved(app)).runs[0]).toMatchObject({ status: 'partial', steps_done: 1 })
  await expect(page.locator('.rt-row')).toContainText('Started')
})

situation('R19', 'Notes on a step ("2 scoops") are still there after pressing Back', 'both', async ({ page, app }) => {
  await routine(app, 'Coffee', [['Grind', 60, 'Use 2 scoops'], ['Brew', 240]])
  await page.goto('/routines')
  await start(page)
  await expect(player(page)).toContainText('Use 2 scoops')
  await done(page)
  await player(page).getByRole('button', { name: /Back/ }).click()
  await expect(stepName(page)).toContainText('Grind')
  await expect(player(page)).toContainText('Use 2 scoops')
})

situation('R20', 'Odd steps: no time at all, a very long name, and three hours', 'both', async ({ page, app }) => {
  const long = 'Check that every single window and door in the whole house is closed and locked before leaving'
  await routine(app, 'Leaving', [['Keys', 0], [long, 30], ['Drive', 10800]])
  await page.goto('/routines')
  await start(page)
  await expect(stepName(page)).toContainText('Keys')
  await done(page)
  await expect(stepName(page)).toContainText(long)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  await done(page)
  await expect(player(page).locator('.rt-time')).toHaveText(/^(3:00:00|2:59:5\d)$/)
})

situation('R21', 'A bedtime routine that runs past midnight counts for the evening it began', 'computer', async ({ page, app }) => {
  await page.clock.install({ time: new Date(`${day()}T23:58:00`) })
  await routine(app, 'Bedtime', [['Teeth', 120], ['Read', 600]])
  await page.goto('/routines')
  await start(page)
  await done(page)
  await page.clock.fastForward(600_000)
  await done(page)
  await expect(finished(page)).toContainText('2/2')
  await expect.poll(async () => (await saved(app)).runs[0]?.local_date).toBe(day())
})

situation('R22', 'Deleted a step by mistake: Undo', 'both', async ({ page, app }) => {
  const r = await routine(app, 'Morning', [['Bed', 60], ['Coffee', 300], ['Pack lunch', 600]])
  await page.goto(`/routines/r/${r.id}`)
  await expect(page.locator('.rt-step')).toHaveCount(3)
  const step = page.locator('.rt-step').filter({ hasText: 'Coffee' })
  const more = step.getByRole('button', { name: 'More' })
  if (await more.count()) await more.click()
  await page.getByRole('button', { name: 'Delete step' }).nth((await more.count()) ? 0 : 1).click()
  await expect(page.locator('.rt-step')).toHaveCount(2)
  await page.getByRole('status').getByRole('button', { name: 'Undo' }).click()
  await expect(page.locator('.rt-step').nth(1)).toContainText('Coffee')
  await expect.poll(async () => (await saved(app)).steps.map((s) => s.name)).toEqual(['Bed', 'Coffee', 'Pack lunch'])
})

situation('R23', 'Look something up in the middle of a routine: the player makes room and keeps counting', 'computer', async ({ page, app }) => {
  const r = await routine(app, 'Morning reset', [['Make bed', 120], ['Vitamins', 60]])
  await app.send('post', '/house/items', { id: id('i'), name: 'Vitamin D drops' })
  await page.goto(`/routines/r/${r.id}`)
  await start(page)
  await done(page)
  await expect(stepName(page)).toHaveText('Vitamins')
  await page.keyboard.press('Control+k')
  await page.getByRole('combobox', { name: 'Search everything' }).fill('vitamin d')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog', { name: 'Vitamin D drops' })).toBeVisible()
  await expect(player(page)).toHaveCount(0)
  await expect(page.locator('.rt-mini')).toContainText('step 2 of 2')
})

const row = (page: Page, name: string) => page.locator('.rt-row').filter({ hasText: name })
/** Something from a row's ⋯ menu on Today. */
async function rowMenu(page: Page, name: string, item: string) {
  await page.getByRole('button', { name: `More for ${name}` }).click()
  await page.locator('.popover').getByRole('button', { name: item }).click()
}

situation('R24', 'It pours: skip the walk today without breaking the streak, then go after all', 'both', async ({ page, app }) => {
  const walk = await routine(app, 'Walk', [['Walk', 600]], { position: 1 })
  await routine(app, 'Dishes', [['Dishes', 600]], { position: 2 })
  for (let i = 1; i < 5; i++) await ran(app, walk, day(-i))
  await page.goto('/routines')
  await expect(page.locator('.rt-upnext-card')).toContainText('Walk')
  await rowMenu(page, 'Walk', 'Skip today')
  await expect(row(page, 'Walk')).toContainText('Skipped')
  await expect(page.locator('.rt-upnext-card')).toContainText('Dishes')
  await expect(page.getByText('0/1 done')).toBeVisible()
  await page.getByRole('status').getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByText('0/2 done')).toBeVisible()
  await rowMenu(page, 'Walk', 'Skip today')
  // Tomorrow the streak is still there.
  await page.clock.setFixedTime(new Date(`${day(1)}T09:00:00`))
  await page.goto(`/routines/r/${walk.id}`)
  await expect(page.locator('.rt-routine-stats')).toContainText('🔥 4')
  await page.clock.setFixedTime(new Date(`${day()}T18:00:00`))
  await page.goto('/routines')
  await rowMenu(page, 'Walk', 'Do it today after all')
  await expect(row(page, 'Walk')).not.toContainText('Skipped')
  await start(page)
  await done(page)
  await finished(page).getByRole('button', { name: 'Close' }).click()
  await expect(row(page, 'Walk')).toContainText('✓ Done')
})

situation('R25', 'A week away: a break from every routine, no reminders, and back a day early', 'both', async ({ page, app }) => {
  await app.people()
  const a = await routine(app, 'Morning', [['Bed', 60]], { start_time: '07:00', remind: true, position: 1 })
  await routine(app, 'Evening', [['Dishes', 60]], { start_time: '20:00', position: 2 })
  await routine(app, 'Ann yoga', [['Stretch', 60]], { owner: ANN, position: 3 })
  for (let i = 1; i <= 3; i++) await ran(app, a, day(-i))
  await page.goto('/routines')
  await page.getByRole('button', { name: 'More', exact: true }).click()
  await page.getByRole('button', { name: /Take a break from all my routines/ }).click()
  const box = page.getByRole('dialog', { name: 'Take a break' })
  await box.getByRole('button', { name: '1 week' }).click()
  await box.getByRole('button', { name: 'Take a break' }).click()
  await expect(page.getByText(/On a break from Morning and Evening, back/)).toBeVisible()
  await expect(row(page, 'Morning')).toContainText('On a break')
  // Three days later, at the time it would start: still away, and quiet.
  await page.clock.install({ time: new Date(`${day(3)}T06:59:30`) })
  await page.goto('/routines')
  await expect(row(page, 'Morning')).toContainText('On a break')
  await page.clock.runFor(60_000)
  await expect(page.getByText('Time for Morning')).toHaveCount(0)
  await page.getByRole('button', { name: 'End the break' }).click()
  await expect(row(page, 'Morning')).not.toContainText('On a break')
  await page.clock.runFor(20_000)
  await expect(page.getByRole('status').filter({ hasText: 'Time for Morning' })).toBeVisible()
  await page.goto(`/routines/r/${a.id}`)
  await expect(page.locator('.rt-routine-stats')).toContainText('🔥 3')
})

situation('R26', 'Hands full: the next step starts by itself, even after the phone slept', 'both', async ({ page, app }) => {
  await page.clock.install({ time: new Date(`${day()}T07:00:00`) })
  const r = await routine(app, 'Stretching', [['Neck', 60], ['Back', 120], ['Legs', 120], ['Rest', 0]])
  await page.goto(`/routines/r/${r.id}`)
  await page.getByRole('button', { name: /Schedule and settings/ }).click()
  await page.getByLabel(/Start the next step by itself/).check()
  await start(page)
  await expect(stepName(page)).toHaveText('Neck')
  await page.clock.fastForward(61_000)
  await expect(stepName(page)).toHaveText('Back')
  await page.clock.fastForward(130_000)
  await expect(stepName(page)).toHaveText('Legs')
  // Asleep through the rest: a step without a time still waits for Done.
  await page.clock.fastForward(900_000)
  await expect(stepName(page)).toHaveText('Rest')
  await expect(player(page)).toContainText('no set time')
  await done(page)
  await expect(finished(page)).toContainText('4/4')
  await expect(finished(page)).toContainText('On time')
})

situation('R27', 'Sounds halfway and the name of each step out loud, kept for next time', 'both', async ({ page, app }) => {
  await page.addInitScript(() => {
    const heard: string[] = ((window as unknown as { heard: string[] }).heard = [])
    Object.defineProperty(window, 'speechSynthesis', { value: { cancel() {}, speak: (u: { text: string }) => heard.push(u.text) } })
    ;(window as unknown as { SpeechSynthesisUtterance: unknown }).SpeechSynthesisUtterance = class {
      constructor(public text: string) {}
    }
  })
  const heard = () => page.evaluate(() => (window as unknown as { heard: string[] }).heard)
  await routine(app, 'Morning', [['Shower', 60], ['Dress', 60]])
  await page.goto('/routines')
  await start(page)
  await page.getByRole('button', { name: 'Sounds and settings' }).click()
  await expect(page.getByLabel("Sound when a step's time is up")).toBeChecked()
  await page.getByLabel("Say each step's name").check()
  await page.getByLabel('Soft sound halfway').check()
  expect(await heard()).toEqual(['Shower'])
  await page.keyboard.press('Escape')
  await done(page)
  await expect.poll(heard).toEqual(['Shower', 'Dress'])
  await page.reload()
  await page.getByRole('button', { name: 'Sounds and settings' }).click()
  await expect(page.getByLabel("Say each step's name")).toBeChecked()
  await expect(page.getByLabel('Soft sound halfway')).toBeChecked()
})

situation('R28', 'A step was forgotten: change the routine while it plays', 'both', async ({ page, app }) => {
  await routine(app, 'Leaving', [['Shoes', 60], ['Coat', 60], ['Lights', 60]])
  await page.goto('/routines')
  await start(page)
  await page.getByRole('button', { name: 'Sounds and settings' }).click()
  await page.getByRole('button', { name: 'Edit the routine' }).click()
  await expect(page.locator('.rt-mini')).toBeVisible()
  await page.getByLabel('New step name').fill('Lunch box')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.locator('.rt-step')).toHaveCount(4)
  await page.locator('.rt-mini-main').click()
  await expect(player(page)).toContainText('Step 1 of 4')
  await expect(player(page).locator('.rt-upnext')).toContainText('Lunch box')
  // Ann takes one out on her phone.
  const { steps } = await saved(app)
  await app.send('delete', `/routines/steps/${steps.find((s) => s.name === 'Coat')!.id}`, undefined, ANN)
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(player(page)).toContainText('Step 1 of 3', { timeout: 20_000 })
  await done(page)
  await expect(stepName(page)).toHaveText('Lights')
})

situation('R29', 'The shower took twice as long: change the plan as soon as the routine is done', 'both', async ({ page, app }) => {
  await page.clock.install({ time: new Date(`${day()}T07:00:00`) })
  await routine(app, 'Morning', [['Shower', 300], ['Dress', 120]])
  await page.goto('/routines')
  await start(page)
  await page.clock.fastForward(600_000)
  await done(page)
  await page.clock.fastForward(118_000)
  await done(page)
  await expect(finished(page)).toContainText('Shower took 10m')
  await expect(finished(page)).not.toContainText('Dress')
  await finished(page).getByRole('button', { name: 'Use 10m' }).click()
  await expect(finished(page)).toContainText('Now 10m')
  await expect.poll(async () => (await saved(app)).steps.find((s) => s.name === 'Shower')?.duration_sec).toBe(600)
})

situation('R30', 'A heads-up 10 minutes before the bedtime routine', 'both', async ({ page, app }) => {
  await page.clock.install({ time: new Date(`${day()}T20:19:30`) })
  const r = await routine(app, 'Bedtime', [['Bath', 600]], { start_time: '20:30' })
  await page.goto(`/routines/r/${r.id}`)
  await page.getByRole('button', { name: /Schedule and settings/ }).click()
  await page.getByLabel('Reminder').selectOption('10 min before')
  await page.clock.runFor(60_000)
  await expect(page.getByRole('status')).toContainText('Bedtime starts in 10 min')
  await page.getByRole('status').getByRole('button', { name: 'Start' }).click()
  await expect(stepName(page)).toHaveText('Bath')
})

situation('R31', 'Did this week go better than last week? Stats for 7 days, 28 days or a year', 'both', async ({ page, app }) => {
  const r = await routine(app, 'Walk', [['Walk', 600]])
  for (const i of [0, 1, 2, 4, 8, 9, 40]) await ran(app, r, day(-i), 600)
  await page.goto('/routines/stats')
  await page.getByRole('button', { name: '7 days' }).click()
  const card = (text: string) => page.locator('.rt-kpis .card').filter({ hasText: text })
  await expect(card('finished in 7 days')).toContainText('4')
  await expect(card('finished in 7 days')).toContainText('2 more')
  await expect(card('spent in 7 days')).toContainText('40 min')
  await page.getByRole('button', { name: '12 months' }).click()
  await expect(card('finished in 12 months')).toContainText('7')
  await expect(page.getByText('Compared to')).toHaveCount(0)
})

situation('R32', "A routine that is Ann's shows Ann's streak, whoever looks at it", 'computer', async ({ page, app }) => {
  await app.people()
  const r = await routine(app, 'Yoga', [['Stretch', 600]], { owner: ANN })
  for (let i = 1; i <= 3; i++) await ran(app, r, day(-i), 600, ANN)
  await page.goto(`/routines/r/${r.id}`)
  await expect(page.locator('.rt-routine-stats')).toContainText('🔥 3')
  await expect(page.getByRole('button', { name: 'Take a break' })).toHaveCount(0)
})

// ---- the second round ----

const routineRow = (page: Page, name: string) => page.locator('.rt-row').filter({ hasText: name })
const more = async (page: Page, name: string, item: string | RegExp) => {
  await routineRow(page, name).getByRole('button', { name: `More for ${name}` }).click()
  await page.getByRole('button', { name: item }).click()
}

situation('R33', 'Did the routine without the app: mark it done, and the streak goes on', 'both', async ({ page, app }) => {
  const r = await routine(app, 'Evening walk', [['Shoes', 60], ['Walk', 1200]], { start_time: '00:01' })
  for (let i = 1; i <= 3; i++) await ran(app, r, day(-i))
  await page.goto('/routines')
  await more(page, 'Evening walk', 'Mark as done')
  await expect(routineRow(page, 'Evening walk')).toContainText('✓ Done')
  await expect.poll(async () => (await saved(app)).runs[0]).toMatchObject({ local_date: day(), status: 'done', steps_done: 2, steps_total: 2 })
  await page.goto(`/routines/r/${r.id}`)
  await expect(page.locator('.rt-routine-stats')).toContainText('🔥 4')
  // It says nothing about how long the steps take.
  await expect(page.locator('.rt-avg')).toHaveCount(2)
  await expect(page.locator('.rt-avg').first()).toHaveText('avg 1m')
})

situation('R34', 'Coat before shoes: put the steps in another order with a finger', 'phone', async ({ page, app }) => {
  const r = await routine(app, 'Leave the house', [['Shoes', 60], ['Coat', 30], ['Keys', 15]])
  await page.goto(`/routines/r/${r.id}`)
  const steps = page.locator('.rt-step')
  const [a, b] = [(await steps.nth(1).boundingBox())!, (await steps.nth(0).boundingBox())!]
  const touch = await page.context().newCDPSession(page)
  const x = Math.round(a.x + 30)
  const at = (y: number) => [{ x, y: Math.round(y) }]
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(a.y + a.height / 2) })
  await page.waitForTimeout(600)
  for (let i = 1; i <= 8; i++) await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(a.y + a.height / 2 + ((b.y + 4 - a.y - a.height / 2) * i) / 8) })
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect.poll(async () => (await saved(app)).steps.map((s) => s.name)).toEqual(['Coat', 'Shoes', 'Keys'])
})

situation('R35', 'Put the pool routine away for the winter, and bring it back', 'both', async ({ page, app }) => {
  const r = await routine(app, 'Pool care', [['Skim', 300]])
  await page.goto(`/routines/r/${r.id}`)
  await page.getByRole('button', { name: 'Archive', exact: true }).click()
  await page.goto('/routines')
  await expect(page.getByRole('main')).not.toContainText('Pool care')
  await page.goto('/routines/all')
  await page.getByRole('main').getByText('Archived').first().click()
  await page.getByRole('link', { name: /Pool care/ }).click()
  await page.getByRole('button', { name: 'Unarchive' }).click()
  await page.goto('/routines')
  await expect(routineRow(page, 'Pool care')).toBeVisible()
})

situation('R36', 'Pressed Start on the wrong routine and saved it: delete that run, and Undo', 'both', async ({ page, app }) => {
  const r = await routine(app, 'Yard work', [['Mow', 1800]])
  for (let i = 0; i < 3; i++) await ran(app, r, day(-i))
  await page.goto(`/routines/r/${r.id}`)
  const streak = page.locator('.rt-routine-stats .card').first()
  await expect(streak).toContainText('🔥 3')
  await page.locator('.rt-run').first().click()
  await page.getByRole('button', { name: 'Delete this run' }).click()
  await expect(streak).toContainText('🔥 2')
  await page.getByRole('status').getByRole('button', { name: 'Undo' }).click()
  await expect(streak).toContainText('🔥 3')
  await expect.poll(async () => (await saved(app)).runs.length).toBe(3)
})

situation('R37', 'Midnight passes with the app open: the routines are ready for the new day', 'both', async ({ page, app }) => {
  const r = await routine(app, 'Morning', [['Make bed', 60]], { start_time: '07:00' })
  await ran(app, r, day())
  await page.clock.install({ time: new Date(`${day()}T23:58:00`) })
  await page.goto('/routines')
  await expect(routineRow(page, 'Morning')).toContainText('✓ Done')
  await page.clock.runFor(5 * 60_000)
  await expect(routineRow(page, 'Morning')).toContainText('Later')
})

situation('R38', 'Ann already locked up tonight: Will sees that before starting it too', 'both', async ({ page, app }) => {
  await app.people()
  const r = await routine(app, 'Close the house', [['Lock the doors', 60], ['Lights', 60]], { start_time: '00:01' })
  await ran(app, r, day(), 60, ANN)
  await page.goto('/routines')
  await expect(routineRow(page, 'Close the house')).toContainText(/Ann did (it|this) at/)
})

situation('R39', 'Two more minutes, please: the finish time moves along', 'both', async ({ page, app }) => {
  await page.clock.install({ time: new Date(`${day()}T07:00:00`) })
  await routine(app, 'Morning', [['Stretch', 300], ['Shower', 600]])
  await page.goto('/routines')
  await start(page)
  await expect(player(page)).toContainText('finish around 7:15 AM')
  await player(page).getByRole('button', { name: '+1 min' }).click()
  await player(page).getByRole('button', { name: '+1 min' }).click()
  await expect(player(page)).toContainText('finish around 7:17 AM')
  await expect(player(page)).toContainText('of 7m')
})

situation('R40', 'The phone turned sideways in the middle of a routine: the time and the buttons still fit', 'phone', async ({ page, app }) => {
  await routine(app, 'Yoga', [['Child pose', 120], ['Down dog', 120], ['Rest', 300]])
  await page.goto('/routines')
  await start(page)
  await page.setViewportSize({ width: 860, height: 390 })
  for (const x of [player(page).locator('.rt-time'), stepName(page), player(page).getByRole('button', { name: '✓ Done' }), player(page).getByRole('button', { name: /Pause/ })]) await expect(x).toBeInViewport({ ratio: 0.99 })
  await done(page)
  await expect(stepName(page)).toHaveText('Down dog')
})

situation('R41', 'A step with a whole recipe in its notes, and a link', 'both', async ({ page, app }) => {
  const recipe = 'Two scoops per bottle\nWater to the 4 oz line\nWarm it, not hot\nhttps://example.com/bottles\n' + Array.from({ length: 12 }, (_, i) => `Line ${i + 1} of the notes`).join('\n')
  await routine(app, 'Feed the baby', [['Make a bottle', 300, recipe], ['Burp', 120]])
  await page.goto('/routines')
  await start(page)
  await expect(player(page).locator('.rt-step-notes')).toContainText('Water to the 4 oz line')
  await expect(player(page).getByRole('link', { name: /example.com/ })).toHaveAttribute('href', 'https://example.com/bottles')
  // All of it can be read, and Done can still be reached.
  await player(page).getByText('Line 12 of the notes').scrollIntoViewIfNeeded()
  await expect(player(page).getByText('Line 12 of the notes')).toBeInViewport()
  await done(page)
  await expect(stepName(page)).toHaveText('Burp')
})

situation('R42', 'Did the bedtime routine last night and forgot the app: mark yesterday as done, and the streak stays', 'both', async ({ page, app }) => {
  const r = await routine(app, 'Bedtime', [['Teeth', 120], ['Read', 900]], { start_time: '21:30' })
  for (const n of [2, 3, 4]) await ran(app, r, day(-n))
  await page.goto(`/routines/r/${r.id}`)
  const streak = page.locator('.rt-routine-stats .card').first()
  await expect(streak).toContainText('🔥 0')
  await page.getByRole('button', { name: 'Mark as done' }).click()
  await page.getByRole('button', { name: 'Yesterday' }).click()
  await expect(streak).toContainText('🔥 4')
  await expect(page.locator('.rt-history li').first()).toContainText('marked as done')
  await expect.poll(async () => (await saved(app)).runs.map((x) => x.local_date).sort().at(-1)).toBe(day(-1))
  // It was the wrong routine after all.
  await page.getByRole('status').getByRole('button', { name: 'Undo' }).click()
  await expect(streak).toContainText('🔥 0')
  await expect.poll(async () => (await saved(app)).runs.length).toBe(3)
})

situation('R43', 'Locking up takes one of us: Ann did it, so it is done for Will too', 'both', async ({ page, app }) => {
  await app.people()
  const r = await routine(app, 'Lock up', [['Doors', 60]], { start_time: '00:01' })
  await page.goto(`/routines/r/${r.id}`)
  await page.getByRole('button', { name: /Schedule and settings/ }).click()
  await page.getByRole('combobox', { name: /^For/ }).selectOption({ label: 'Everyone, one of us is enough' })
  await ran(app, r, day(-1), 60, ANN)
  await ran(app, r, day(), 60, ANN)
  await page.goto('/routines')
  await expect(routineRow(page, 'Lock up')).toContainText('✓ Done')
  await expect(routineRow(page, 'Lock up')).toContainText('Ann did it at 8 AM')
  await page.goto(`/routines/r/${r.id}`)
  await expect(page.locator('.rt-routine-stats .card').first()).toContainText('🔥 2')
})

situation('R44', 'Only the stretching today: that is not the whole morning done', 'both', async ({ page, app, isMobile }) => {
  const r = await routine(app, 'Morning', [['Make bed', 60], ['Stretch', 300], ['Coffee', 300]])
  await page.goto(`/routines/r/${r.id}`)
  const step = page.locator('.rt-step').nth(1)
  if (isMobile) await step.getByRole('button', { name: 'More' }).click()
  await step.getByRole('button', { name: 'Play just this step' }).click()
  await expect(stepName(page)).toHaveText('Stretch')
  await done(page)
  await finished(page).getByRole('button', { name: 'Close' }).click()
  await page.goto('/routines')
  await expect(routineRow(page, 'Morning')).toContainText('Started')
  await expect.poll(async () => (await saved(app)).runs[0]).toMatchObject({ status: 'partial', steps_done: 1 })
})

// ---------- third round ----------

situation('R45', 'Fed the baby twice today: the streak counts the day once, Stats shows both', 'both', async ({ page, app }) => {
  const r = await routine(app, 'Feed the baby', [['Bottle', 60]])
  await ran(app, r, day(-1))
  await ran(app, r, day())
  await page.goto('/routines')
  await page.getByRole('button', { name: 'Start Feed the baby' }).click()
  await done(page)
  await finished(page).getByRole('button', { name: 'Close' }).click()
  await page.goto(`/routines/r/${r.id}`)
  await expect(page.locator('.rt-routine-stats .card').first()).toContainText('🔥 2')
  await expect(page.locator('.rt-run')).toHaveCount(3)
})

situation('R46', 'The signal drops in the middle of a routine: it goes on, and the run is saved afterwards', 'both', async ({ page, app }) => {
  await routine(app, 'Morning', [['Make bed', 60], ['Coffee', 60]])
  await page.goto('/routines')
  await start(page)
  await page.route('**/api/**', (r) => r.abort())
  await done(page)
  await done(page)
  await expect(finished(page)).toContainText('2/2')
  await finished(page).getByRole('button', { name: 'Close' }).click()
  await expect(page.locator('.rt-row')).toContainText('✓ Done')
  await page.unroute('**/api/**')
  await expect.poll(async () => (await saved(app)).runs.length, { timeout: 15_000 }).toBe(1)
})

situation('R47', 'How long a step takes, the way people write it: 1h 30m, 90s, 2:15, and nonsense', 'both', async ({ page, app }) => {
  const r = await routine(app, 'Baking', [])
  await page.goto(`/routines/r/${r.id}`)
  const add = page.locator('.rt-add')
  for (const [text, sec] of [['1h 30m', 5400], ['90s', 90], ['2:15', 135], ['1.5', 90], ['20 minutes', 1200]] as const) {
    await page.getByLabel('New step name').fill(`Step ${text}`)
    await add.getByLabel('Length').fill(text)
    await add.getByRole('button', { name: 'Add', exact: true }).click()
    await expect.poll(async () => (await saved(app)).steps.find((s) => s.name === `Step ${text}`)?.duration_sec, text).toBe(sec)
  }
  await page.getByLabel('New step name').fill('Step nonsense')
  await add.getByLabel('Length').fill('a while')
  await expect(add.getByRole('button', { name: 'Add', exact: true })).toBeDisabled()
})

situation('R48', 'Ann deletes the routine Will is in the middle of', 'both', async ({ page, app }) => {
  const r = await routine(app, 'Morning', [['Make bed', 60], ['Coffee', 60]])
  await page.goto('/routines')
  await start(page)
  await app.send('delete', `/routines/routines/${r.id}`, undefined, ANN)
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await page.evaluate(() => void document.dispatchEvent(new Event('visibilitychange')))
  await page.waitForTimeout(500)
  // He can finish what he was doing.
  await done(page)
  await expect(stepName(page)).toContainText('Coffee')
  await done(page)
  await expect(finished(page)).toContainText('2/2')
})

situation('R49', 'Both of us change the same routine at once: her new step and his new name are both kept', 'both', async ({ page, ann, app }) => {
  const r = await routine(app, 'Evening', [['Dishes', 600]])
  await Promise.all([page.goto(`/routines/r/${r.id}`), ann.goto(`/routines/r/${r.id}`)])
  await ann.getByLabel('New step name').fill('Trash')
  await page.getByRole('main').getByRole('button', { name: 'Evening', exact: true }).click()
  await page.getByLabel('Routine name').fill('Evening reset')
  await Promise.all([ann.getByRole('button', { name: 'Add', exact: true }).click(), page.keyboard.press('Enter')])
  await expect.poll(async () => { const s = await saved(app); return [s.routines[0].name, s.steps.map((x) => x.name)] }).toEqual(['Evening reset', ['Dishes', 'Trash']])
})

situation('R50', 'From now on only on weekdays: the days done before still count', 'computer', async ({ page, app }) => {
  const r = await routine(app, 'Workout', [['Weights', 60]])
  for (let i = 0; i < 9; i++) await ran(app, r, day(-i))
  await page.goto(`/routines/r/${r.id}`)
  const streak = page.locator('.rt-routine-stats .card').first()
  await expect(streak).toContainText('🔥 9')
  await page.getByRole('button', { name: /Schedule and settings/ }).click()
  await page.getByRole('button', { name: 'Weekdays' }).click()
  await expect.poll(async () => (await saved(app)).routines[0]).toMatchObject({ days_mask: 62 })
  await expect(streak).toContainText('🔥 9')
})

situation('R51', 'A step got a better name: how long it takes on average is still known', 'both', async ({ page, app }) => {
  const r = await routine(app, 'Morning', [['Shower', 300]])
  for (let i = 1; i <= 3; i++) await ran(app, r, day(-i), 540)
  await page.goto(`/routines/r/${r.id}`)
  await page.locator('.rt-step').getByRole('button', { name: 'Shower', exact: true }).click()
  await page.getByLabel('Step name', { exact: true }).fill('Shower and shave')
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await saved(app)).steps[0].name).toBe('Shower and shave')
  await expect(page.locator('.rt-avg')).toHaveText('avg 9m')
})

situation('R52', 'On the phone, Back while a routine plays goes back, and the routine keeps running', 'phone', async ({ page, app }) => {
  await routine(app, 'Morning', [['Make bed', 600]])
  await page.goto('/tasks/today')
  await page.getByRole('link', { name: 'Routines' }).last().click()
  await start(page)
  await expect(stepName(page)).toContainText('Make bed')
  await page.goBack()
  await expect(page.locator('.rt-mini').or(player(page))).toBeVisible()
  expect((await saved(app)).runs.length).toBe(0)
})
