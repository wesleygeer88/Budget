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
  await page.locator('.rt-row').filter({ hasText: 'Stretching' }).getByRole('button').click()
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
