import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { routinesApi } from './routines'
import { caller, testDb } from './testDb'

let close: () => Promise<void>
let call: ReturnType<typeof caller>
let ann: ReturnType<typeof caller>

beforeAll(async () => {
  const t = await testDb()
  close = t.close
  call = caller(routinesApi, t.db)
  ann = caller(routinesApi, t.db, 'ann@example.com')
})
afterAll(() => close())

interface Loaded {
  routines: { id: string; name: string; remind: boolean; remind_before: number; auto_next: boolean; either: boolean; days_mask: number }[]
  steps: { id: string; routine_id: string; name: string; duration_sec: number }[]
  runs: { id: string; routine_id: string | null; routine_name: string; status: string; actual_sec: number; steps_done: number; steps_total: number }[]
  stepStats: { step_id: string; times: number; avg_sec: number }[]
  deleted: { id: string; name: string }[]
  breaks: { id: string; routine_id: string; who: string; from_date: string; to_date: string }[]
}
const load = async () => (await call('GET', '')).body as unknown as Loaded

const run = (id: string, routine_id: string, steps: object[]) => ({
  id,
  routine_id,
  routine_name: 'Morning',
  routine_emoji: '☀️',
  local_date: new Date().toISOString().slice(0, 10),
  started_at: new Date(Date.now() - 600_000).toISOString(),
  finished_at: new Date().toISOString(),
  status: 'done',
  steps,
})

describe('routines api', () => {
  const morning = {
    id: 'morning',
    name: 'Morning',
    days_mask: 62,
    steps: [
      { id: 's1', name: 'Make bed', duration_sec: 120, position: 1 },
      { id: 's2', name: 'Shower', duration_sec: 600, position: 2 },
    ],
  }

  it('makes a routine with its steps; sending it twice keeps one', async () => {
    for (let i = 0; i < 2; i++) expect((await call('POST', '/routines', morning)).status).toBe(200)
    const d = await load()
    expect(d.routines).toHaveLength(1)
    expect(d.routines[0]).toMatchObject({ name: 'Morning', days_mask: 62, remind: true })
    expect(d.steps.map((s) => s.name)).toEqual(['Make bed', 'Shower'])
  })

  it('saves a run once, with the time each step took', async () => {
    const r = run('r1', 'morning', [
      { id: 'rs1', step_id: 's1', name: 'Make bed', planned_sec: 120, actual_sec: 90, outcome: 'done' },
      { id: 'rs2', step_id: 'gone', name: 'Old step', planned_sec: 60, actual_sec: 30, outcome: 'done' },
    ])
    for (let i = 0; i < 2; i++) expect((await call('POST', '/runs', r)).status).toBe(200)
    const d = await load()
    expect(d.runs).toHaveLength(1)
    expect(d.runs[0]).toMatchObject({ actual_sec: 120, status: 'done' })
    expect(d.stepStats).toEqual([expect.objectContaining({ step_id: 's1', times: 1, avg_sec: 90 })])
  })

  it('deletes a step and brings it back in its old place, with the time it usually takes', async () => {
    for (let i = 0; i < 2; i++) expect((await call('DELETE', '/steps/s1')).status).toBe(200)
    expect((await load()).steps.map((s) => s.name)).toEqual(['Shower'])
    for (let i = 0; i < 2; i++) expect((await call('POST', '/steps/s1/restore')).status).toBe(200)
    const d = await load()
    expect(d.steps.map((s) => s.name)).toEqual(['Make bed', 'Shower'])
    expect(d.stepStats).toEqual([expect.objectContaining({ step_id: 's1', times: 1 })])
  })

  it('a deleted routine leaves its runs in the history, and comes back with its steps and history', async () => {
    await call('DELETE', '/routines/morning')
    const gone = await load()
    expect(gone.routines).toHaveLength(0)
    expect(gone.steps).toHaveLength(0)
    expect(gone.runs[0]).toMatchObject({ routine_id: null, routine_name: 'Morning' })
    expect(gone.deleted).toEqual([expect.objectContaining({ id: 'morning', name: 'Morning' })])
    await call('POST', '/routines/morning/restore')
    const back = await load()
    expect(back.routines).toHaveLength(1)
    expect(back.steps).toHaveLength(2)
    expect(back.runs[0]).toMatchObject({ routine_id: 'morning' })
    expect(back.deleted).toEqual([])
  })

  it('a run saved while someone else deleted the routine keeps its place for when it comes back', async () => {
    await call('DELETE', '/routines/morning')
    const r = run('r2', 'morning', [{ id: 'rs3', step_id: 's1', name: 'Make bed', planned_sec: 120, actual_sec: 100, outcome: 'done' }])
    expect((await call('POST', '/runs', r)).status).toBe(200)
    await call('POST', '/routines/morning/restore')
    expect((await load()).runs.filter((x) => x.routine_id === 'morning')).toHaveLength(2)
  })

  it('a deleted run counts nowhere until it is brought back', async () => {
    await call('DELETE', '/runs/r2')
    let d = await load()
    expect(d.runs.map((x) => x.id)).toEqual(['r1'])
    expect(d.stepStats[0].times).toBe(1)
    await call('POST', '/runs/r2/restore')
    d = await load()
    expect(d.runs).toHaveLength(2)
    expect(d.stepStats[0].times).toBe(2)
  })

  it('saves a run with as many steps as a routine can have', async () => {
    const steps = Array.from({ length: 200 }, (_, i) => ({ id: `big-${i}`, name: `Step ${i}`, duration_sec: 60, position: i }))
    expect((await call('POST', '/routines', { id: 'big', name: 'Big', steps })).status).toBe(200)
    const r = run('r-big', 'big', steps.map((s) => ({ id: `run-${s.id}`, step_id: s.id, name: s.name, planned_sec: 60, actual_sec: 50, outcome: 'done' })))
    expect((await call('POST', '/runs', r)).status).toBe(200)
    expect((await load()).stepStats.filter((s) => s.step_id.startsWith('big-'))).toHaveLength(200)
  })

  it('refuses what it cannot store', async () => {
    expect((await call('POST', '/routines', { id: 'x', name: '  ' })).body.error).toBe('name is required')
    expect((await call('POST', '/routines', { id: 'x', name: 'X', start_time: '25:00' })).status).toBe(400)
    expect((await call('POST', '/steps', { id: 's9', name: 'Lost' })).body.error).toBe('routine_id is required')
    expect((await call('POST', '/routines/morning/explode')).status).toBe(404)
    expect((await call('DELETE', '/constructor/x')).status).toBe(404)
  })

  it('starting the next step by itself and an earlier reminder are off until they are chosen', async () => {
    expect((await load()).routines.find((r) => r.id === 'morning')).toMatchObject({ auto_next: false, remind_before: 0 })
    expect((await call('PATCH', '/routines/morning', { auto_next: true, remind_before: 15 })).status).toBe(200)
    expect((await load()).routines.find((r) => r.id === 'morning')).toMatchObject({ auto_next: true, remind_before: 15 })
    expect((await call('PATCH', '/routines/morning', { remind_before: -5 })).status).toBe(400)
    await call('PATCH', '/routines/morning', { auto_next: false, remind_before: null })
    expect((await load()).routines.find((r) => r.id === 'morning')).toMatchObject({ auto_next: false, remind_before: 0 })
  })
})

describe('done without playing it', () => {
  it('a run whose steps have no times leaves the averages alone', async () => {
    const before = (await load()).stepStats
    const byHand = run('byhand', 'morning', [
      { id: 'bh1', step_id: null, name: 'Make bed', planned_sec: 120, actual_sec: 0, outcome: 'done' },
      { id: 'bh2', step_id: null, name: 'Shower', planned_sec: 600, actual_sec: 0, outcome: 'done' },
    ])
    expect((await call('POST', '/runs', byHand)).status).toBe(200)
    const d = await load()
    expect(d.runs.find((r) => r.id === 'byhand')).toMatchObject({ status: 'done', steps_done: 2, steps_total: 2, actual_sec: 0 })
    expect(d.stepStats).toEqual(before)
  })
})

describe('one of us is enough', () => {
  it('is off until it is chosen', async () => {
    await call('POST', '/routines', { id: 'lock', name: 'Lock up' })
    const lock = async () => (await load()).routines.find((r) => r.id === 'lock')
    expect(await lock()).toMatchObject({ either: false })
    expect((await call('PATCH', '/routines/lock', { either: true })).status).toBe(200)
    expect(await lock()).toMatchObject({ either: true })
    await call('PATCH', '/routines/lock', { owner: 'ann@example.com', either: null })
    expect(await lock()).toMatchObject({ either: false })
  })
})

describe('days off', () => {
  const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10)
  const off = (id: string, from: number, to: number, routine_id = 'morning') => ({ id, routine_id, from_date: day(from), to_date: day(to) })

  it('are kept for the person who takes them, once, for several routines at a time', async () => {
    const before = (await load()) as Loaded & { version: number }
    for (let i = 0; i < 2; i++) expect((await call('POST', '/breaks', { breaks: [off('b1', 0, 6), off('b2', 0, 6, 'big')] })).status).toBe(200)
    await ann('POST', '/breaks', { breaks: [off('b3', 0, 0)] })
    const d = (await load()) as Loaded & { version: number }
    expect(d.breaks.map((b) => [b.id, b.routine_id, b.who]).sort()).toEqual([
      ['b1', 'morning', 'will@example.com'],
      ['b2', 'big', 'will@example.com'],
      ['b3', 'morning', 'ann@example.com'],
    ])
    expect(d.version).toBeGreaterThan(before.version)
  })

  it('can end sooner, be called off, and be brought back', async () => {
    expect((await call('PATCH', '/breaks/b1', { to_date: day(2) })).status).toBe(200)
    expect((await load()).breaks.find((b) => b.id === 'b1')).toMatchObject({ from_date: day(0), to_date: day(2) })
    await call('DELETE', '/breaks/b1')
    expect((await load()).breaks.map((b) => b.id).sort()).toEqual(['b2', 'b3'])
    await call('POST', '/breaks/b1/restore')
    expect((await load()).breaks.find((b) => b.id === 'b1')).toMatchObject({ to_date: day(2) })
  })

  it('refuses days that make no sense', async () => {
    expect((await call('POST', '/breaks', { breaks: [off('b9', 3, 1)] })).body.error).toBe('A break ends on or after its first day')
    expect((await call('POST', '/breaks', { breaks: [{ ...off('b9', 0, 1), to_date: 'Sunday' }] })).status).toBe(400)
    expect((await call('POST', '/breaks', { breaks: [] })).status).toBe(400)
    expect((await call('POST', '/breaks', { breaks: [{ from_date: day(0), to_date: day(1) }] })).status).toBe(400)
    expect((await call('PATCH', '/breaks/b1', { to_date: day(-1) })).status).toBe(400)
    expect((await call('PATCH', '/breaks/nope', { to_date: day(1) })).status).toBe(404)
  })
})
