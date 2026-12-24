import { describe, expect, it } from 'vitest'
import { addToTime, bestStreak, clock, describeDays, humanDuration, parseDuration, shortDuration, streak, WEEKDAYS } from './time'

describe('durations', () => {
  it('parses what people type', () => {
    expect(parseDuration('5')).toBe(300)
    expect(parseDuration('1.5')).toBe(90)
    expect(parseDuration('1:30')).toBe(90)
    expect(parseDuration('90s')).toBe(90)
    expect(parseDuration('2 min')).toBe(120)
    expect(parseDuration('1h 15m')).toBe(4500)
    expect(parseDuration('1 hr, 5 min')).toBe(3900)
    expect(parseDuration('soon')).toBeNull()
    expect(parseDuration('5 apples')).toBeNull()
    expect(parseDuration('')).toBeNull()
  })
  it('formats clocks and words', () => {
    expect(clock(305)).toBe('5:05')
    expect(clock(-42)).toBe('+0:42')
    expect(clock(3725)).toBe('1:02:05')
    expect(humanDuration(45)).toBe('45 sec')
    expect(humanDuration(90)).toBe('1 min 30 sec')
    expect(humanDuration(600)).toBe('10 min')
    expect(humanDuration(4800)).toBe('1 hr 20 min')
    expect(shortDuration(90)).toBe('1m 30s')
    expect(shortDuration(300)).toBe('5m')
  })
  it('adds to clock times across midnight', () => {
    expect(addToTime('07:30', 1800)).toBe('08:00')
    expect(addToTime('23:50', 1200)).toBe('00:10')
  })
})

describe('days', () => {
  it('describes schedules', () => {
    expect(describeDays(127)).toBe('Every day')
    expect(describeDays(WEEKDAYS)).toBe('Weekdays')
    expect(describeDays(0b1000001)).toBe('Weekends')
    expect(describeDays(0b0101010)).toBe('Mon, Wed, Fri')
    expect(describeDays(0)).toBe('')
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
