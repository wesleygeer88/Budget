import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { houseApi } from './house'
import { tasksApi } from './tasks'
import { caller, testDb } from './testDb'

let close: () => Promise<void>
let call: ReturnType<typeof caller>
let tasks: ReturnType<typeof caller>

beforeAll(async () => {
  const t = await testDb()
  close = t.close
  call = caller(houseApi, t.db)
  tasks = caller(tasksApi, t.db)
})
afterAll(() => close())

interface Loaded {
  places: { id: string; name: string; parent_id: string | null; kind: string }[]
  items: { id: string; name: string; place_id: string | null; in_item_id: string | null }[]
  categories: { id: string; name: string }[]
  maintenance: { id: string; name: string; task_id: string | null; due_date: string | null; times_done: number }[]
}
const load = async () => (await call('GET', '')).body as unknown as Loaded

describe('house api', () => {
  it('adds a room, a shelf in it and a thing; sending it twice keeps one', async () => {
    for (let i = 0; i < 2; i++) {
      await call('POST', '/places', { id: 'garage', name: 'Garage', kind: 'room' })
      await call('POST', '/places', { id: 'shelf', name: 'Shelf', kind: 'spot', parent_id: 'garage' })
      expect((await call('POST', '/items', { id: 'drill', name: 'Drill', place_id: 'shelf' })).status).toBe(200)
    }
    const d = await load()
    expect(d.items).toHaveLength(1)
    expect(d.places.map((p) => p.name).sort()).toEqual(['Garage', 'Shelf'])
  })

  it('a place cannot go inside itself, however far down', async () => {
    expect((await call('PATCH', '/places/garage', { parent_id: 'shelf' })).status).toBe(400)
  })

  it('removing a place moves what was in it up one', async () => {
    await call('DELETE', '/places/shelf')
    expect((await load()).items[0].place_id).toBe('garage')
  })

  it('says so when a category name is taken', async () => {
    const r = await call('POST', '/categories', { id: 'c9', name: 'tools' })
    expect(r.status).toBe(400)
    expect(r.body.error).toBe('There is already a category with that name.')
  })

  it('maintenance is a repeating task in the Home project, made once', async () => {
    const m = { id: 'filter', name: 'Change furnace filter', schedule: { due_date: '2027-01-01', due_string: 'every 3 months', recurrence: { freq: 'month', interval: 3 } } }
    for (let i = 0; i < 2; i++) expect((await call('POST', '/maintenance', m)).status).toBe(200)
    const t = (await tasks('GET', '')).body as unknown as { projects: { name: string }[]; tasks: { content: string; due_date: string }[] }
    expect(t.projects.map((p) => p.name)).toEqual(['Home'])
    expect(t.tasks).toEqual([expect.objectContaining({ content: 'Change furnace filter', due_date: '2027-01-01' })])
    expect((await load()).maintenance[0]).toMatchObject({ name: 'Change furnace filter', due_date: '2027-01-01', times_done: 0 })
  })

  it('its task deleted in Tasks leaves the item without a schedule; a new schedule makes a new task', async () => {
    const taskId = (await load()).maintenance[0].task_id
    await tasks('POST', `/items/${taskId}/delete`, { deletion_id: 'gone' })
    expect((await load()).maintenance[0]).toMatchObject({ name: 'Change furnace filter', task_id: null, due_date: null })
    await call('PATCH', '/maintenance/filter', { schedule: { due_date: '2027-02-01', due_string: 'every month', recurrence: { freq: 'month', interval: 1 } } })
    const m = (await load()).maintenance[0]
    expect(m).toMatchObject({ due_date: '2027-02-01' })
    expect(m.task_id).not.toBe(taskId)
    await call('DELETE', '/maintenance/filter')
    const t = (await tasks('GET', '')).body as unknown as { tasks: unknown[]; deletions: { name: string }[] }
    expect(t.tasks).toEqual([])
    expect(t.deletions.map((d) => d.name)).toEqual(['Change furnace filter', 'Change furnace filter'])
  })
})
