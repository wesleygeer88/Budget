import { describe, expect, it } from 'vitest'
import { addToTime, clock, humanDuration, parseDuration, shortDuration } from './time'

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
