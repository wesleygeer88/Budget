import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { budgetApi } from './budget'
import { houseApi } from './house'
import { tasksApi } from './tasks'
import { caller, testDb } from './testDb'

let close: () => Promise<void>
let call: ReturnType<typeof caller>
let tasks: ReturnType<typeof caller>
let budget: ReturnType<typeof caller>

beforeAll(async () => {
  const t = await testDb()
  close = t.close
  call = caller(houseApi, t.db)
  tasks = caller(tasksApi, t.db)
  budget = caller(budgetApi, t.db)
})
afterAll(() => close())

interface Loaded {
  version: number
  places: { id: string; name: string; parent_id: string | null; kind: string }[]
  items: { id: string; name: string; place_id: string | null; in_item_id: string | null }[]
  facts: { id: string; label: string }[]
  categories: { id: string; name: string }[]
  maintenance: { id: string; name: string; task_id: string | null; item_id: string | null; due_date: string | null; times_done: number }[]
  jobs: { id: string; item_id: string | null; contact_id: string | null; item_was: string | null; contact_was: string | null }[]
  deleted: { kind: string; id: string; name: string }[]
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

  it('maintenance is a repeating task in Chores and scheduled tidy, made once', async () => {
    const m = { id: 'filter', name: 'Change furnace filter', schedule: { due_date: '2027-01-01', due_string: 'every 3 months', recurrence: { freq: 'month', interval: 3 } } }
    for (let i = 0; i < 2; i++) expect((await call('POST', '/maintenance', m)).status).toBe(200)
    const t = (await tasks('GET', '')).body as unknown as { projects: { name: string }[]; tasks: { content: string; due_date: string }[] }
    expect(t.projects.map((p) => p.name)).toEqual(['Chores and scheduled tidy'])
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

describe('deleting in House', () => {
  const add = (kind: string, id: string, more: object) => call('POST', `/${kind}`, { id, ...more })
  const ids = (rows: { id: string }[]) => rows.map((r) => r.id).sort()

  it('a room, a shelf in it and a bin on it: what was inside moves up, and undo puts it all back', async () => {
    await add('places', 'den', { name: 'Den' })
    await add('places', 'cabinet', { name: 'Cabinet', kind: 'spot', parent_id: 'den' })
    await add('items', 'bin', { name: 'Bin', place_id: 'cabinet' })
    await add('items', 'cable', { name: 'Cable', in_item_id: 'bin' })
    await add('facts', 'f1', { label: 'Lid', value: 'red', item_id: 'bin' })
    await add('jobs', 'j1', { kind: 'repair', title: 'Fix the lid', item_id: 'bin' })
    const seen = async () => {
      const d = await load()
      const cable = d.items.find((i) => i.id === 'cable')!
      return {
        places: ids(d.places.filter((p) => ['den', 'cabinet'].includes(p.id))),
        cable: [cable.place_id, cable.in_item_id],
        facts: ids(d.facts),
        job: d.jobs.find((j) => j.id === 'j1')!.item_id,
      }
    }
    const before = await seen()
    expect(before).toEqual({ places: ['cabinet', 'den'], cable: [null, 'bin'], facts: ['f1'], job: 'bin' })
    await call('DELETE', '/items/bin')
    expect(await seen()).toEqual({ places: ['cabinet', 'den'], cable: ['cabinet', null], facts: [], job: null })
    await call('DELETE', '/places/cabinet')
    expect(await seen()).toMatchObject({ places: ['den'], cable: ['den', null] })
    await call('DELETE', '/places/den')
    expect(await seen()).toMatchObject({ places: [], cable: [null, null] })
    expect((await load()).deleted.map((d) => d.name).slice(0, 3)).toEqual(['Den', 'Cabinet', 'Bin'])
    for (const what of ['places/den', 'places/cabinet', 'items/bin', 'items/bin']) expect((await call('POST', `/${what}/restore`)).status).toBe(200)
    expect(await seen()).toEqual(before)
  })

  it('a shelf whose room is gone becomes a room of its own meanwhile', async () => {
    await call('DELETE', '/places/den')
    expect((await load()).places.find((p) => p.id === 'cabinet')).toMatchObject({ parent_id: null, kind: 'room' })
    await call('POST', '/places/den/restore')
    expect((await load()).places.find((p) => p.id === 'cabinet')).toMatchObject({ parent_id: 'den', kind: 'spot' })
  })

  it('maintenance goes with its reminder task, and both come back', async () => {
    await add('maintenance', 'gutters', { name: 'Clean gutters', schedule: { due_date: '2027-10-15', due_string: 'every oct 15', recurrence: { freq: 'year', interval: 1 } } })
    const open = async () => ((await tasks('GET', '')).body as unknown as { tasks: { content: string }[] }).tasks.map((t) => t.content)
    await call('DELETE', '/maintenance/gutters')
    expect([(await load()).maintenance, await open()]).toEqual([[], []])
    await call('POST', '/maintenance/gutters/restore')
    expect((await load()).maintenance[0]).toMatchObject({ name: 'Clean gutters', due_date: '2027-10-15' })
    expect(await open()).toEqual(['Clean gutters'])
  })

  it('a reminder can be taken off, and set again', async () => {
    const when = async () => (await load()).maintenance.find((m) => m.id === 'gutters')!
    const open = async () => ((await tasks('GET', '')).body as unknown as { tasks: { content: string }[] }).tasks.map((t) => t.content)
    await call('PATCH', '/maintenance/gutters', { schedule: null })
    expect(await when()).toMatchObject({ task_id: null, due_date: null })
    expect(await open()).toEqual([])
    await call('PATCH', '/maintenance/gutters', { schedule: { due_date: '2028-10-15', due_string: 'every oct 15', recurrence: { freq: 'year', interval: 1 } } })
    expect(await when()).toMatchObject({ due_date: '2028-10-15' })
    expect(await open()).toEqual(['Clean gutters'])
  })

  it('says so when something deleted meanwhile is changed', async () => {
    await add('contacts', 'pat', { name: 'Pat Plumber' })
    await add('jobs', 'j2', { kind: 'repair', title: 'Leak', contact_id: 'pat' })
    await call('DELETE', '/contacts/pat')
    expect((await load()).jobs.find((j) => j.id === 'j2')).toMatchObject({ contact_id: null, contact_was: 'Pat Plumber' })
    const r = await call('PATCH', '/contacts/pat', { phone: '555' })
    expect(r.status).toBe(400)
    expect(r.body.error).toContain('deleted')
    await call('POST', '/contacts/pat/restore')
    expect((await load()).jobs.find((j) => j.id === 'j2')).toMatchObject({ contact_id: 'pat', contact_was: null })
  })

  it('a repair still says what it was on after that is deleted', async () => {
    await add('items', 'mower', { name: 'Lawn mower' })
    await add('jobs', 'j3', { kind: 'repair', title: 'New blade', item_id: 'mower' })
    expect((await load()).jobs.find((j) => j.id === 'j3')).toMatchObject({ item_id: 'mower', item_was: null })
    await call('DELETE', '/items/mower')
    // Changing something else about it doesn't lose that.
    await call('PATCH', '/jobs/j3', { notes: 'Did it ourselves' })
    expect((await load()).jobs.find((j) => j.id === 'j3')).toMatchObject({ item_id: null, item_was: 'Lawn mower' })
    await call('POST', '/items/mower/restore')
    expect((await load()).jobs.find((j) => j.id === 'j3')).toMatchObject({ item_id: 'mower', item_was: null })
  })
})

describe('house api', () => {
  it('a box cannot go inside itself, however many boxes down', async () => {
    await call('POST', '/items', { id: 'big', name: 'Big box' })
    await call('POST', '/items', { id: 'mid', name: 'Middle box', in_item_id: 'big' })
    await call('POST', '/items', { id: 'small', name: 'Small box', in_item_id: 'mid' })
    for (const bin of ['big', 'mid', 'small']) expect((await call('PATCH', '/items/big', { in_item_id: bin })).status, bin).toBe(400)
    expect((await call('PATCH', '/items/small', { in_item_id: 'big' })).status).toBe(200)
    expect((await call('POST', '/items', { id: 'me', name: 'Odd', in_item_id: 'me' })).status).toBe(400)
  })

  it('has a new version when something it shows changes in Tasks or Budget', async () => {
    const version = async () => Number((await call('GET', '/version')).body.version)
    const start = await version()
    await tasks('POST', '/items', { id: 'other', content: 'Something else' })
    const afterTask = await version()
    await budget('PUT', '/settings', { members: ['Will'] })
    const afterBudget = await version()
    expect(afterTask).toBeGreaterThan(start)
    expect(afterBudget).toBeGreaterThan(afterTask)
    const change = await call('PATCH', '/items/big', { notes: 'x' })
    expect(change.body.version).toBe(afterBudget + 1)
    expect((await load()).version).toBe(afterBudget + 1)
  })
})

describe('which list maintenance goes to in Tasks', () => {
  const schedule = { due_date: '2027-03-01', due_string: 'every month', recurrence: { freq: 'month', interval: 1 } }
  const where = async (name: string) => {
    const t = (await tasks('GET', '')).body as unknown as Record<'projects' | 'sections', { id: string; name: string }[]> & { tasks: { id: string; content: string; project_id: string; section_id: string | null }[] }
    const task = t.tasks.find((x) => x.content === name)!
    return { id: task.id, at: [t.projects.find((p) => p.id === task.project_id)?.name, t.sections.find((s) => s.id === task.section_id)?.name] }
  }
  const upkeep = async (id: string, more: object) => expect((await call('POST', '/maintenance', { id: id.replace(' ', '-'), name: id, schedule, ...more })).status).toBe(200)

  beforeAll(async () => {
    await tasks('POST', '/projects', { id: 'house-outdoors', name: 'Outdoors', position: 2 })
    await tasks('POST', '/sections', { id: 'house-basement', project_id: 'house-chores', name: 'Downstairs', position: 2 })
    await tasks('POST', '/sections', { id: 's-deck', project_id: 'house-outdoors', name: 'Deck', position: 1 })
    await call('POST', '/places', { id: 'house-basement', name: 'Basement', kind: 'room' })
    await call('POST', '/places', { id: 'laundry', name: 'Laundry', kind: 'spot', parent_id: 'house-basement' })
    await call('POST', '/places', { id: 'p-deck', name: 'deck', kind: 'outside' })
    await call('POST', '/places', { id: 'pond', name: 'Pond', kind: 'outside' })
    await call('POST', '/items', { id: 'furnace', name: 'Furnace', place_id: 'laundry' })
  })

  it('the section for its place, by id or by name, or for the nearest place around it', async () => {
    await upkeep('dryer', { place_id: 'laundry' })
    await upkeep('seal', { place_id: 'p-deck' })
    await upkeep('pump', { place_id: 'pond' })
    await upkeep('furnace filter', { item_id: 'furnace' })
    await upkeep('alarms', {})
    expect((await where('dryer')).at).toEqual(['Chores and scheduled tidy', 'Downstairs'])
    expect((await where('seal')).at).toEqual(['Outdoors', 'Deck'])
    expect((await where('pump')).at).toEqual(['Outdoors', undefined])
    expect((await where('furnace filter')).at).toEqual(['Chores and scheduled tidy', 'Downstairs'])
    expect((await where('alarms')).at).toEqual(['Chores and scheduled tidy', 'General'])
  })

  it('another place moves the task, but not one somebody moved themselves', async () => {
    const { id } = await where('alarms')
    await tasks('POST', '/items', { id: 'battery', content: 'Buy batteries', parent_id: id, project_id: 'house-chores' })
    await call('PATCH', '/maintenance/alarms', { place_id: 'p-deck' })
    expect((await where('Buy batteries')).at).toEqual(['Outdoors', 'Deck'])
    expect((await where('alarms')).at).toEqual(['Outdoors', 'Deck'])
    await tasks('PATCH', `/items/${(await where('alarms')).id}`, { project_id: null, section_id: null })
    await call('PATCH', '/maintenance/alarms', { place_id: 'laundry' })
    expect((await where('alarms')).at).toEqual([undefined, undefined])
  })

  it('makes a new Chores list when the old one was deleted', async () => {
    await tasks('DELETE', '/projects/house-chores')
    await upkeep('vents', { place_id: 'laundry' })
    expect((await where('vents')).at).toEqual(['Chores and scheduled tidy', 'General'])
  })
})
