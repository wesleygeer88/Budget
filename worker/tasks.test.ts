import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { tasksApi } from './tasks'
import { caller, testDb } from './testDb'

let close: () => Promise<void>
let call: ReturnType<typeof caller>
let ann: ReturnType<typeof caller>

beforeAll(async () => {
  const t = await testDb()
  close = t.close
  call = caller(tasksApi, t.db, 'will@example.com')
  ann = caller(tasksApi, t.db, 'ann.example@example.com')
})
afterAll(() => close())

interface Loaded {
  version: number
  projects: { id: string; parent_id: string | null; archived: boolean; favorite: boolean }[]
  labels: { id: string; favorite: boolean }[]
  filters: { id: string; name: string; query: string; favorite: boolean }[]
  sections: { id: string }[]
  deletions: { id: string; kind: string; name: string; deleted_by: string }[]
  tasks: { id: string; content: string; due_date: string | null; completed_at: string | null; project_id: string | null; section_id: string | null; parent_id: string | null; labels: string[] }[]
  completions: { id: string; task_id: string; completed_by: string }[]
  people: { email: string; name: string }[]
  views: Record<string, unknown>
  comments: { id: string; task_id: string; text: string; created_by: string; edited_at: string | null }[]
  settings: { daily_goal: number; weekly_goal: number; days_off: number; remind_before: number | null }
  reminders: { id: string; task_id: string; minutes: number | null; at: string | null }[]
}
const load = async () => (await call('GET', '')).body as unknown as Loaded
const task = async (id: string) => (await load()).tasks.find((t) => t.id === id)

describe('tasks api', () => {
  it('adds, changes and deletes a task, moving the version on each time', async () => {
    const before = (await load()).version
    expect((await call('POST', '/items', { id: 'milk', content: 'Buy milk', labels: ['l1'] })).status).toBe(200)
    expect(await task('milk')).toMatchObject({ content: 'Buy milk', labels: ['l1'], completed_at: null })
    await call('PATCH', '/items/milk', { content: 'Buy oat milk', due_date: '2027-01-05' })
    expect(await task('milk')).toMatchObject({ content: 'Buy oat milk', due_date: '2027-01-05' })
    await call('DELETE', '/items/milk')
    expect(await task('milk')).toBeUndefined()
    expect((await load()).version).toBe(before + 3)
  })

  it('adding the same task twice keeps one, unchanged', async () => {
    await call('POST', '/items', { id: 'twice', content: 'First' })
    const again = await call('POST', '/items', { id: 'twice', content: 'Second' })
    expect(again.status).toBe(200)
    expect((await load()).tasks.filter((t) => t.id === 'twice')).toHaveLength(1)
    expect(await task('twice')).toMatchObject({ content: 'First' })
  })

  it('refuses what it cannot store', async () => {
    expect((await call('POST', '/items', { content: 'No id' })).status).toBe(400)
    expect((await call('POST', '/items', { id: 'x', content: '' })).body.error).toBe('content is required')
    expect((await call('PATCH', '/items/twice', { due_date: 'tomorrow' })).body.error).toMatch(/YYYY-MM-DD/)
    // A year still being typed, and a month there isn't.
    for (const due_date of ['0027-01-05', '2027-13-05', '2027-01-32']) expect((await call('PATCH', '/items/twice', { due_date })).status, due_date).toBe(400)
    expect((await call('PATCH', '/items/twice', { priority: 9 })).status).toBe(400)
    expect((await call('GET', '/nothing')).status).toBe(404)
  })

  it('completing a task closes its open sub-tasks, and undo brings them back', async () => {
    await call('POST', '/items', { id: 'trip', content: 'Plan trip' })
    await call('POST', '/items', { id: 'trip-1', content: 'Book flights', parent_id: 'trip' })
    await call('POST', '/items/trip/complete', { completion_id: 'c1' })
    expect((await task('trip'))?.completed_at).toBeTruthy()
    expect((await task('trip-1'))?.completed_at).toBeTruthy()
    await call('POST', '/completions/c1/undo')
    expect((await task('trip'))?.completed_at).toBeNull()
    expect((await task('trip-1'))?.completed_at).toBeNull()
  })

  it('a sub-task that opens again opens the finished tasks it is in, and nothing else', async () => {
    const done = async (...ids: string[]) => {
      const { tasks } = await load()
      return ids.filter((id) => tasks.find((t) => t.id === id)!.completed_at)
    }
    const rows = async () => (await load()).completions.filter((c) => c.task_id.startsWith('feast')).map((c) => c.id)
    await call('POST', '/items', { id: 'feast', content: 'Family dinner' })
    await call('POST', '/items', { id: 'feast-food', content: 'Food', parent_id: 'feast' })
    await call('POST', '/items', { id: 'feast-cake', content: 'Order the cake', parent_id: 'feast-food' })
    await call('POST', '/items', { id: 'feast-cards', content: 'Send the cards', parent_id: 'feast' })
    await call('POST', '/items/feast-cake/complete', { completion_id: 'c-cake' })
    await call('POST', '/items/feast/complete', { completion_id: 'c-feast' })
    expect(await done('feast', 'feast-food', 'feast-cake', 'feast-cards')).toHaveLength(4)
    // Checked off by itself: undoing that opens what it's in as well.
    for (let i = 0; i < 2; i++) expect((await call('POST', '/completions/c-cake/undo')).status).toBe(200)
    expect(await done('feast', 'feast-food', 'feast-cake', 'feast-cards')).toEqual(['feast-cards'])
    expect(await rows()).toEqual([])
    // Finished along with the dinner, so without a completion of its own.
    await call('POST', '/items/feast/complete', { completion_id: 'c-feast-2' })
    for (let i = 0; i < 2; i++) expect((await call('POST', '/items/feast-food/reopen')).status).toBe(200)
    expect(await done('feast', 'feast-food', 'feast-cake', 'feast-cards')).toEqual(['feast-cake', 'feast-cards'])
    expect(await rows()).toEqual([])
  })

  it('opening a repeating task again keeps the earlier times it was done', async () => {
    await call('POST', '/items', { id: 'car', content: 'Car' })
    await call('POST', '/items', { id: 'wash', content: 'Wash it', parent_id: 'car', due_date: '2027-01-02', recurrence: { freq: 'week', interval: 1 } })
    await call('POST', '/items/wash/complete', { completion_id: 'c-wash', next_due: { date: '2027-01-09' } })
    await call('POST', '/items/car/complete', { completion_id: 'c-car' })
    expect((await task('wash'))?.completed_at).toBeTruthy()
    await call('POST', '/items/wash/reopen')
    expect(await task('wash')).toMatchObject({ completed_at: null, due_date: '2027-01-09' })
    expect((await load()).completions.filter((c) => ['wash', 'car'].includes(c.task_id)).map((c) => c.id)).toEqual(['c-wash'])
  })

  it('a completion or an undo sent twice counts once', async () => {
    await call('POST', '/items', { id: 'trash', content: 'Trash out', due_date: '2027-01-05', recurrence: { freq: 'week', interval: 1 } })
    for (let i = 0; i < 2; i++) expect((await call('POST', '/items/trash/complete', { completion_id: 'c2', next_due: { date: '2027-01-12' } })).status).toBe(200)
    expect(await task('trash')).toMatchObject({ due_date: '2027-01-12', completed_at: null })
    expect((await load()).completions.filter((c) => c.task_id === 'trash')).toHaveLength(1)
    for (let i = 0; i < 2; i++) expect((await call('POST', '/completions/c2/undo')).status).toBe(200)
    expect(await task('trash')).toMatchObject({ due_date: '2027-01-05' })
  })

  it("remembers who's who, and a name can be changed", async () => {
    await ann('GET', '')
    expect((await load()).people).toEqual([
      { email: 'ann.example@example.com', name: 'Ann example' },
      { email: 'will@example.com', name: 'Will' },
    ])
    expect((await call('PATCH', `/people/${encodeURIComponent('ann.example@example.com')}`, { name: ' Annie ' })).status).toBe(200)
    expect((await load()).people[0].name).toBe('Annie')
    expect((await call('PATCH', '/people/ann.example%40example.com', { name: ' ' })).status).toBe(400)
  })

  it('deleting a label takes it off every task', async () => {
    await call('POST', '/labels', { id: 'l1', name: 'errand' })
    await call('POST', '/items', { id: 'post', content: 'Post office', labels: ['l1', 'l2'] })
    await call('DELETE', '/labels/l1')
    expect((await task('post'))?.labels).toEqual(['l2'])
  })

  it('completing a repeating task opens its checked-off sub-tasks for next time; undo checks them again', async () => {
    await call('POST', '/items', { id: 'clean', content: 'Clean the house', due_date: '2027-01-02', recurrence: { freq: 'week', interval: 1 } })
    await call('POST', '/items', { id: 'mop', content: 'Mop', parent_id: 'clean' })
    await call('POST', '/items', { id: 'dust', content: 'Dust', parent_id: 'clean' })
    await call('POST', '/items/mop/complete', { completion_id: 'c-mop' })
    const mopped = (await task('mop'))?.completed_at
    await call('POST', '/items/clean/complete', { completion_id: 'c-clean', next_due: { date: '2027-01-09' } })
    expect((await task('mop'))?.completed_at).toBeNull()
    expect(await task('clean')).toMatchObject({ due_date: '2027-01-09', completed_at: null })
    await call('POST', '/completions/c-clean/undo')
    expect((await task('mop'))?.completed_at).toBe(mopped)
    expect((await task('dust'))?.completed_at).toBeNull()
    expect(await task('clean')).toMatchObject({ due_date: '2027-01-02' })
  })
})

describe('deleting in tasks can be undone', () => {
  it('a task goes with its sub-tasks and comes back with them', async () => {
    await call('POST', '/items', { id: 'party', content: 'Plan birthday' })
    await call('POST', '/items', { id: 'cake', content: 'Order cake', parent_id: 'party' })
    await call('POST', '/items', { id: 'candles', content: 'Candles', parent_id: 'cake' })
    for (let i = 0; i < 2; i++) expect((await call('POST', '/items/party/delete', { deletion_id: 'd1' })).status).toBe(200)
    const d = await load()
    expect(d.tasks.filter((t) => ['party', 'cake', 'candles'].includes(t.id))).toEqual([])
    expect(d.deletions[0]).toMatchObject({ id: 'd1', kind: 'task', name: 'Plan birthday', deleted_by: 'will@example.com' })
    for (let i = 0; i < 2; i++) expect((await call('POST', '/deletions/d1/undo')).status).toBe(200)
    expect(await task('candles')).toMatchObject({ parent_id: 'cake' })
    expect((await load()).deletions.map((x) => x.id)).not.toContain('d1')
  })

  it('a project goes with its sections and tasks and comes back with them', async () => {
    await call('POST', '/projects', { id: 'taxes', name: 'Taxes' })
    await call('POST', '/sections', { id: 'forms', name: 'Forms', project_id: 'taxes' })
    await call('POST', '/items', { id: 'w2', content: 'Find W-2', project_id: 'taxes', section_id: 'forms' })
    await call('POST', '/items', { id: 'old', content: 'Old one', project_id: 'taxes' })
    await call('POST', '/items/old/delete', { deletion_id: 'd-old' })
    await call('POST', '/projects/taxes/delete', { deletion_id: 'd2' })
    let d = await load()
    expect(d.projects.map((p) => p.id)).not.toContain('taxes')
    expect(d.sections.map((p) => p.id)).not.toContain('forms')
    expect(await task('w2')).toBeUndefined()
    await call('POST', '/deletions/d2/undo')
    d = await load()
    expect(d.projects.map((p) => p.id)).toContain('taxes')
    expect(await task('w2')).toMatchObject({ project_id: 'taxes', section_id: 'forms' })
    // What had been deleted before the project stays deleted.
    expect(await task('old')).toBeUndefined()
  })

  it('a task whose project is gone comes back in the Inbox', async () => {
    await call('POST', '/items/w2/delete', { deletion_id: 'd3' })
    await call('POST', '/projects/taxes/delete', { deletion_id: 'd4' })
    await call('POST', '/deletions/d3/undo')
    expect(await task('w2')).toMatchObject({ project_id: null, section_id: null })
  })

  it('a task put somewhere the other person just deleted or finished goes where there still is a place', async () => {
    await call('POST', '/projects', { id: 'camp', name: 'Camping' })
    await call('POST', '/sections', { id: 'food', project_id: 'camp', name: 'Food' })
    await call('POST', '/items', { id: 'cook', content: 'Cook', project_id: 'camp', section_id: 'food' })
    await call('POST', '/items', { id: 'here', content: 'Already here' })
    await ann('DELETE', '/sections/food')
    await call('POST', '/items', { id: 'eggs', content: 'Eggs', project_id: 'camp', section_id: 'food' })
    expect(await task('eggs')).toMatchObject({ project_id: 'camp', section_id: null })
    await call('POST', '/items', { id: 'pan', content: 'Pan', project_id: 'camp', parent_id: 'cook' })
    expect(await task('pan')).toMatchObject({ project_id: 'camp', parent_id: null })
    await call('POST', '/items', { id: 'fire', content: 'Fire', project_id: 'camp' })
    await ann('POST', '/items/fire/complete', { completion_id: 'c-fire' })
    await call('POST', '/items', { id: 'matches', content: 'Matches', project_id: 'camp', parent_id: 'fire' })
    expect(await task('matches')).toMatchObject({ project_id: 'camp', parent_id: null, completed_at: null })
    await ann('DELETE', '/projects/camp')
    await call('POST', '/items', { id: 'tent', content: 'Tent', project_id: 'camp', parent_id: 'cook' })
    expect(await task('tent')).toMatchObject({ project_id: null, section_id: null, parent_id: null })
    await call('PATCH', '/items/here', { project_id: 'camp', section_id: null, content: 'Moved' })
    expect(await task('here')).toMatchObject({ project_id: null, content: 'Moved' })
  })

  it('a section goes with its tasks and comes back with them', async () => {
    await call('POST', '/projects', { id: 'garden', name: 'Garden' })
    await call('POST', '/sections', { id: 'spring', name: 'Spring', project_id: 'garden' })
    await call('POST', '/items', { id: 'seeds', content: 'Seeds', project_id: 'garden', section_id: 'spring' })
    await call('DELETE', '/sections/spring')
    expect(await task('seeds')).toBeUndefined()
    const { id } = (await load()).deletions.find((x) => x.name === 'Spring')!
    await call('POST', `/deletions/${id}/undo`)
    expect(await task('seeds')).toMatchObject({ section_id: 'spring' })
  })

  it('several tasks deleted together come back together', async () => {
    for (const id of ['m1', 'm2', 'm3']) await call('POST', '/items', { id, content: `Many ${id}` })
    for (const id of ['m1', 'm2', 'm3']) await call('POST', `/items/${id}/delete`, { deletion_id: 'd-many', name: '3 tasks' })
    const d = await load()
    expect(d.tasks.filter((t) => t.content.startsWith('Many'))).toEqual([])
    expect(d.deletions.filter((x) => x.id === 'd-many')).toMatchObject([{ name: '3 tasks' }])
    await call('POST', '/deletions/d-many/undo')
    expect((await load()).tasks.filter((t) => t.content.startsWith('Many'))).toHaveLength(3)
  })
})

describe('comments', () => {
  const comments = async () => (await load()).comments

  it('either person can add one, and it says who and whether it was changed', async () => {
    await call('POST', '/items', { id: 'sink', content: 'Fix the sink' })
    for (let i = 0; i < 2; i++) await call('POST', '/comments', { id: 'c1', task_id: 'sink', text: 'Part arrives Friday' })
    await ann('POST', '/comments', { id: 'c2', task_id: 'sink', text: 'I can be home' })
    expect(await comments()).toMatchObject([
      { id: 'c1', text: 'Part arrives Friday', created_by: 'will@example.com', edited_at: null },
      { id: 'c2', text: 'I can be home', created_by: 'ann.example@example.com' },
    ])
    await call('PATCH', '/comments/c1', { text: 'Part arrives Saturday' })
    const [c1] = await comments()
    expect(c1.text).toBe('Part arrives Saturday')
    expect(c1.edited_at).toBeTruthy()
    expect((await call('POST', '/comments', { id: 'c3', task_id: 'sink', text: '' })).status).toBe(400)
    expect((await call('POST', '/comments', { id: 'c3', text: 'Lost' })).status).toBe(400)
  })

  it('a deleted one comes back, and they go and come back with their task', async () => {
    await call('DELETE', '/comments/c1')
    expect((await comments()).map((c) => c.id)).toEqual(['c2'])
    await call('POST', '/comments/c1/restore')
    expect((await comments()).map((c) => c.id)).toEqual(['c1', 'c2'])
    await call('POST', '/items/sink/delete', { deletion_id: 'd-sink' })
    expect(await comments()).toEqual([])
    await call('POST', '/deletions/d-sink/undo')
    expect(await comments()).toHaveLength(2)
  })
})

describe('filters, favorites and projects in projects', () => {
  it('keeps saved filters, and a deleted one can be added again', async () => {
    const filter = { id: 'f1', name: 'Do first', query: '(overdue | today) & p1', color: 'red', favorite: true, position: 1 }
    expect((await call('POST', '/filters', { ...filter, query: '' })).body.error).toBe('query is required')
    await call('POST', '/filters', filter)
    await ann('PATCH', '/filters/f1', { name: 'First', favorite: false })
    expect((await load()).filters).toEqual([{ ...filter, name: 'First', favorite: false }])
    await call('DELETE', '/filters/f1')
    expect((await load()).filters).toEqual([])
    await call('POST', '/filters', filter)
    expect((await load()).filters).toEqual([filter])
  })

  it('puts a project inside another, archives it, and marks favorites', async () => {
    await call('POST', '/projects', { id: 'big', name: 'Big' })
    await call('POST', '/projects', { id: 'small', name: 'Small', parent_id: 'big' })
    await call('PATCH', '/projects/small', { archived: true, favorite: true })
    expect((await load()).projects.find((p) => p.id === 'small')).toMatchObject({ parent_id: 'big', archived: true, favorite: true })
    await call('PATCH', '/projects/small', { parent_id: null, archived: false })
    expect((await load()).projects.find((p) => p.id === 'small')).toMatchObject({ parent_id: null, archived: false })
    await call('POST', '/labels', { id: 'errand', name: 'errand', favorite: true })
    expect((await load()).labels.find((l) => l.id === 'errand')).toMatchObject({ favorite: true })
  })

  it("remembers how each person sees a list, without changing the other person's", async () => {
    expect((await call('POST', '/views', { view: 'today' })).status).toBe(400)
    await call('POST', '/views', { view: 'today', options: { group: 'priority' } })
    await call('POST', '/views', { view: 'today', options: { group: 'label', layout: 'board' } })
    await ann('POST', '/views', { view: 'inbox', options: { sort: 'name' } })
    expect((await load()).views).toEqual({ today: { group: 'label', layout: 'board' } })
    await call('POST', '/views', { view: 'today', options: null })
    expect((await load()).views).toEqual({})
  })

  it('keeps a deadline next to the date', async () => {
    await call('POST', '/items', { id: 'taxes', content: 'File taxes', due_date: '2027-03-20', deadline: '2027-04-15' })
    expect(await task('taxes')).toMatchObject({ due_date: '2027-03-20', deadline: '2027-04-15' })
    expect((await call('PATCH', '/items/taxes', { deadline: 'april' })).status).toBe(400)
    await call('PATCH', '/items/taxes', { deadline: null })
    expect(await task('taxes')).toMatchObject({ deadline: null })
    // One that repeats takes its deadline along, and back on undo.
    await call('POST', '/items', { id: 'rent', content: 'Pay rent', due_date: '2027-03-28', deadline: '2027-04-01', recurrence: { freq: 'month', interval: 1 } })
    await call('POST', '/items/rent/complete', { completion_id: 'rent-1', next_due: { date: '2027-04-28', time: null } })
    expect(await task('rent')).toMatchObject({ due_date: '2027-04-28', deadline: '2027-05-02' })
    await call('POST', '/completions/rent-1/undo')
    expect(await task('rent')).toMatchObject({ due_date: '2027-03-28', deadline: '2027-04-01' })
  })
})

describe('goals and reminders', () => {
  const annLoads = async () => (await ann('GET', '')).body as unknown as Loaded

  it('starts with 5 a day, 25 a week, weekends off and a reminder at the time; each person changes their own', async () => {
    expect((await load()).settings).toEqual({ daily_goal: 5, weekly_goal: 25, days_off: 65, remind_before: 0 })
    expect((await call('POST', '/settings', { daily_goal: 3 })).status).toBe(200)
    expect((await call('POST', '/settings', { days_off: 0, remind_before: null })).status).toBe(200)
    expect((await load()).settings).toEqual({ daily_goal: 3, weekly_goal: 25, days_off: 0, remind_before: null })
    expect((await annLoads()).settings).toMatchObject({ daily_goal: 5, remind_before: 0 })
    for (const wrong of [{ daily_goal: -1 }, { daily_goal: 2.5 }, { days_off: 128 }, { weekly_goal: null }, { remind_before: '10' }, {}]) expect((await call('POST', '/settings', wrong)).status).toBe(400)
  })

  it('counts what each person finished, by the minute and project, and what was undone no longer', async () => {
    await call('POST', '/projects', { id: 'garden', name: 'Garden' })
    for (const id of ['dig', 'plant', 'water']) await call('POST', '/items', { id, content: id, project_id: 'garden' })
    const total = async (who: typeof call) => {
      const { done } = (await who('GET', '/productivity')).body as unknown as { done: [string, string | null, number][] }
      return done.filter(([, p]) => p === 'garden').reduce((a, [at, , n]) => (expect(at).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\dZ$/), a + n), 0)
    }
    await call('POST', '/items/dig/complete', { completion_id: 'c-dig' })
    await call('POST', '/items/plant/complete', { completion_id: 'c-plant' })
    await ann('POST', '/items/water/complete', { completion_id: 'c-water' })
    expect([await total(call), await total(ann)]).toEqual([2, 1])
    await call('POST', '/completions/c-dig/undo')
    expect(await total(call)).toBe(1)
  })

  it('gets older completed tasks on request', async () => {
    const all = (await load()).completions as unknown as { id: string; completed_at: string }[]
    const { completions } = (await call('GET', `/completions?before=${encodeURIComponent(all[1].completed_at)}`)).body as unknown as { completions: { id: string; closed_ids: string[] }[] }
    expect(completions.map((c) => c.id)).toEqual(all.filter((c) => c.completed_at < all[1].completed_at).map((c) => c.id))
    expect(Array.isArray(completions[0]?.closed_ids ?? [])).toBe(true)
  })

  it('keeps reminders for the person who set them, until they or their task are deleted', async () => {
    await call('POST', '/items', { id: 'dentist', content: 'Dentist', due_date: '2027-03-01', due_time: '15:00' })
    for (let i = 0; i < 2; i++) expect((await call('POST', '/reminders', { id: 'rem1', task_id: 'dentist', minutes: 30 })).status).toBe(200)
    await call('POST', '/reminders', { id: 'rem2', task_id: 'dentist', at: '2027-02-28T18:30' })
    await ann('POST', '/reminders', { id: 'rem3', task_id: 'dentist', minutes: 0 })
    expect((await load()).reminders).toEqual([
      { id: 'rem1', task_id: 'dentist', minutes: 30, at: null },
      { id: 'rem2', task_id: 'dentist', minutes: null, at: '2027-02-28T18:30' },
    ])
    expect((await annLoads()).reminders.map((r) => r.id)).toEqual(['rem3'])
    await call('DELETE', '/reminders/rem1')
    expect((await load()).reminders.map((r) => r.id)).toEqual(['rem2'])
    await call('POST', '/reminders/rem1/restore')
    expect((await load()).reminders).toHaveLength(2)
    await call('POST', '/items/dentist/delete', { deletion_id: 'del-dentist' })
    expect((await load()).reminders).toEqual([])
    await call('POST', '/deletions/del-dentist/undo')
    expect((await load()).reminders).toHaveLength(2)
  })

  it('refuses a reminder without a moment, or with two', async () => {
    const bad = [{}, { minutes: 5, at: '2027-02-28T18:30' }, { minutes: -5 }, { at: '6pm' }, { at: '2027-02-28 18:30' }]
    for (const more of bad) expect((await call('POST', '/reminders', { id: 'rem9', task_id: 'dentist', ...more })).status).toBe(400)
    expect((await call('POST', '/reminders', { id: 'rem9', minutes: 5 })).status).toBe(400)
  })
})
