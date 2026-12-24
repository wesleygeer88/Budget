import { describe, expect, it } from 'vitest'
import { breaksOf, completionRate, daysOff, lanes, todayState } from './derive'
import type { Break, Routine, Run, Step } from './model'

const at = (...spans: [number, number][]) => lanes(spans, (x) => x).map(({ item, lane, of }) => `${item[0]}-${item[1]} ${lane + 1}/${of}`)

describe('lanes for the week', () => {
  it('gives things at different times the whole width', () => {
    expect(at([60, 90], [90, 120])).toEqual(['60-90 1/1', '90-120 1/1'])
  })
  it('puts things at the same time side by side', () => {
    expect(at([390, 420], [390, 420])).toEqual(['390-420 1/2', '390-420 2/2'])
  })
  it('reuses a lane that is free again', () => {
    expect(at([0, 100], [10, 40], [50, 90], [100, 120])).toEqual(['0-100 1/2', '10-40 2/2', '50-90 2/2', '100-120 1/1'])
  })
})

describe('how often a routine got done', () => {
  const r = { id: 'r', days_mask: 127, created_at: new Date(2027, 0, 10, 21).toISOString() } as Routine
  const run = (local_date: string) => ({ routine_id: 'r', status: 'done', local_date }) as Run
  it('counts from the day it was made on this calendar, also when made late in the evening', () => {
    expect(completionRate([], r, '2026-12-14', '2027-01-12', '2027-01-12')).toEqual({ done: 0, scheduled: 2 })
    expect(completionRate([run('2027-01-10'), run('2027-01-12')], r, '2026-12-14', '2027-01-12', '2027-01-12')).toEqual({ done: 2, scheduled: 3 })
  })
  it('looks at the days asked for, and leaves days off out', () => {
    const runs = [run('2027-01-11'), run('2027-01-13'), run('2027-01-20')]
    expect(completionRate(runs, r, '2027-01-11', '2027-01-14', '2027-01-20')).toEqual({ done: 2, scheduled: 4 })
    const off = daysOff([{ from_date: '2027-01-12', to_date: '2027-01-13' } as Break])
    expect(completionRate(runs, r, '2027-01-11', '2027-01-14', '2027-01-20', off)).toEqual({ done: 2, scheduled: 3 })
  })
})

describe('days off', () => {
  const r = { id: 'r', start_time: '07:00' } as Routine
  const breaks: Break[] = [
    { id: 'a', routine_id: 'r', who: 'will@example.com', from_date: '2027-01-10', to_date: '2027-01-12' },
    { id: 'b', routine_id: 'other', who: 'will@example.com', from_date: '2027-01-14', to_date: '2027-01-14' },
  ]
  it("are one person's, for one routine", () => {
    const will = daysOff(breaksOf(breaks, r, 'will@example.com'))
    expect(['2027-01-09', '2027-01-10', '2027-01-12', '2027-01-13', '2027-01-14'].map(will)).toEqual([false, true, true, false, false])
    expect(breaksOf(breaks, r, 'ann@example.com')).toEqual([])
    expect(breaksOf(breaks, r, null)).toHaveLength(1)
  })
  it('today is off until it gets done anyway', () => {
    const steps = [{ duration_sec: 600 } as Step]
    const done = { routine_id: 'r', status: 'done', local_date: '2027-01-10' } as Run
    expect(todayState(r, steps, [], '2027-01-10', 12 * 60)).toBe('missed')
    expect(todayState(r, steps, [], '2027-01-10', 12 * 60, true)).toBe('off')
    expect(todayState(r, steps, [done], '2027-01-10', 12 * 60, true)).toBe('done')
  })
})
