import { describe, expect, it } from 'vitest'
import { completionRate, lanes } from './derive'
import type { Routine, Run } from './model'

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
    expect(completionRate([], r, '2027-01-12')).toEqual({ done: 0, scheduled: 2 })
    expect(completionRate([run('2027-01-10'), run('2027-01-12')], r, '2027-01-12')).toEqual({ done: 2, scheduled: 3 })
  })
})
