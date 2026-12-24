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
  tasks: { id: string; content: string; due_date: string | null; completed_at: string | null; project_id: string | null; labels: string[] }[]
  completions: { id: string; task_id: string; completed_by: string }[]
  people: { email: string; name: string }[]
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
})
