import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { routinesApi } from './routines'
import { caller, testDb } from './testDb'

let close: () => Promise<void>
let call: ReturnType<typeof caller>

beforeAll(async () => {
  const t = await testDb()
  close = t.close
  call = caller(routinesApi, t.db)
})
afterAll(() => close())

interface Loaded {
  routines: { id: string; name: string; remind: boolean; days_mask: number }[]
  steps: { id: string; routine_id: string; name: string; duration_sec: number }[]
  runs: { id: string; routine_id: string | null; routine_name: string; status: string; actual_sec: number }[]
  stepStats: { step_id: string; times: number; avg_sec: number }[]
  deleted: { id: string; name: string }[]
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
})
