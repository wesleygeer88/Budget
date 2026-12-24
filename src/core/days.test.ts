import { describe, expect, it } from 'vitest'
import { bestStreak, describeDays, sensibleDay, streak, WEEKDAYS } from './days'

describe('days', () => {
  it('describes schedules', () => {
    expect(describeDays(127)).toBe('Every day')
    expect(describeDays(WEEKDAYS)).toBe('Weekdays')
    expect(describeDays(0b1000001)).toBe('Weekends')
    expect(describeDays(0b0101010)).toBe('Mon, Wed, Fri')
    expect(describeDays(0)).toBe('')
  })
  it('tells a year that is meant from one still being typed', () => {
    for (const d of ['1950-01-01', '2026-12-24', '2099-12-31', '2027-01']) expect(sensibleDay(d), d).toBe(true)
    for (const d of ['', '0002-01-05', '0202-01-05', '1949-12-31', '2100-01-01', '20270-01-05']) expect(sensibleDay(d), d).toBe(false)
  })
})

describe('streaks', () => {
  // 2026-12-07 is a Monday.
  it('counts back from today, and today not done yet does not break it', () => {
    const done = new Set(['2026-12-07', '2026-12-08', '2026-12-09'])
    expect(streak(done, 127, '2026-12-09')).toBe(3)
    expect(streak(done, 127, '2026-12-10')).toBe(3)
    expect(streak(done, 127, '2026-12-11')).toBe(0)
  })
  it('skips days the routine is not scheduled', () => {
    // Fri 12-04, weekend off, Mon 12-07
    const done = new Set(['2026-12-04', '2026-12-07'])
    expect(streak(done, WEEKDAYS, '2026-12-07')).toBe(2)
    expect(bestStreak(done, WEEKDAYS)).toBe(2)
    expect(bestStreak(done, 127)).toBe(1)
  })
  it('a day off does not break it, and a day done anyway still counts', () => {
    const done = new Set(['2026-12-07', '2026-12-08', '2026-12-11'])
    const off = (d: string) => d === '2026-12-09' || d === '2026-12-10' || d === '2026-12-11'
    expect(streak(done, 127, '2026-12-11')).toBe(1)
    expect(streak(done, 127, '2026-12-11', off)).toBe(3)
    expect(bestStreak(done, 127, off)).toBe(3)
    // Still away: the streak waits.
    expect(streak(new Set(['2026-12-07', '2026-12-08']), 127, '2026-12-10', off)).toBe(2)
  })
})
