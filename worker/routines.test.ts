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

  it('keeps the history when the routine is deleted', async () => {
    await call('DELETE', '/routines/morning')
    const d = await load()
    expect(d.routines).toHaveLength(0)
    expect(d.steps).toHaveLength(0)
    expect(d.runs[0]).toMatchObject({ routine_id: null, routine_name: 'Morning' })
  })

  it('refuses what it cannot store', async () => {
    expect((await call('POST', '/routines', { id: 'x', name: '  ' })).body.error).toBe('name is required')
    expect((await call('POST', '/routines', { id: 'x', name: 'X', start_time: '25:00' })).status).toBe(400)
    expect((await call('POST', '/steps', { id: 's9', name: 'Lost' })).body.error).toBe('routine_id is required')
  })
})
