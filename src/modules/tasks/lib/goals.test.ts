import { describe, expect, it } from 'vitest'
import { addDays } from '../../../core/days'
import { cheer, mondayOf, progress, type Done } from './goals'
import type { Settings } from './model'

const WED = '2026-12-23'
const settings: Settings = { daily_goal: 2, weekly_goal: 6, days_off: 0b1000001, remind_before: 0 }
/** So many tasks done on a day, around noon there. */
const on = (day: string, n: number, project: string | null = 'home'): Done => [new Date(`${day}T12:00`).toISOString(), project, n]

describe('goals', () => {
  it('knows where a week starts', () => {
    expect([mondayOf(WED), mondayOf('2026-12-21'), mondayOf('2026-12-27'), mondayOf('2027-01-01')]).toEqual(['2026-12-21', '2026-12-21', '2026-12-21', '2026-12-28'])
  })

  it('counts today, this week, the last 7 days and the last 4 weeks, by project', () => {
    const p = progress([on(WED, 1), on(WED, 2, 'work'), on('2026-12-21', 3), on('2026-12-17', 1, null), on('2026-12-02', 4), on('2026-11-29', 9)], settings, WED)
    expect([p.today, p.week]).toEqual([3, 6])
    expect(p.days.map((d) => [d.from.slice(8), d.n])).toEqual([['17', 1], ['18', 0], ['19', 0], ['20', 0], ['21', 3], ['22', 0], ['23', 3]])
    expect(p.days[6].parts).toEqual([['work', 2], ['home', 1]])
    expect(p.weeks.map((w) => [w.from, w.n])).toEqual([['2026-11-30', 4], ['2026-12-07', 0], ['2026-12-14', 1], ['2026-12-21', 6]])
  })

  it('counts late in the evening for that day, not for the next one in London', () => {
    const late = new Date(2026, 11, 23, 23, 50).toISOString()
    expect(progress([[late, null, 1]], settings, WED).today).toBe(1)
  })

  it('a streak goes over the weekend, and today only counts once the goal is reached', () => {
    // Thursday 17, Friday 18, Monday 21, Tuesday 22; one on Wednesday so far.
    const days = ['2026-12-17', '2026-12-18', '2026-12-21', '2026-12-22'].map((d) => on(d, 2))
    expect(progress([...days, on(WED, 1)], settings, WED).dayStreak).toEqual({ now: 4, best: 4 })
    expect(progress([...days, on(WED, 2)], settings, WED).dayStreak).toEqual({ now: 5, best: 5 })
    // One reached on a Saturday adds to it; a Friday without breaks it.
    expect(progress([...days, on('2026-12-19', 2)], settings, WED).dayStreak.now).toBe(5)
    expect(progress(days.filter(([at]) => !at.startsWith('2026-12-18')), settings, WED).dayStreak).toEqual({ now: 2, best: 2 })
    expect(progress(days, { ...settings, days_off: 0 }, WED).dayStreak.now).toBe(2)
  })

  it('weeks in a row', () => {
    const weeks = [1, 2, 3, 5, 6].map((n) => on(addDays('2026-12-22', -7 * n), 6))
    expect(progress(weeks, settings, WED).weekStreak).toEqual({ now: 3, best: 3 })
    expect(progress([...weeks, on(WED, 6)], settings, WED).weekStreak).toEqual({ now: 4, best: 4 })
  })

  it('without a goal there is no streak', () => {
    const p = progress([on(WED, 8)], { ...settings, daily_goal: 0, weekly_goal: 0 }, WED)
    expect([p.today, p.dayStreak, p.weekStreak]).toEqual([8, { now: 0, best: 0 }, { now: 0, best: 0 }])
  })

  it('cheers once, when a goal is reached', () => {
    const [today, monday] = [new Date(`${WED}T09:00`).toISOString(), new Date('2026-12-21T09:00').toISOString()]
    expect([[], [today], [today, today]].map((mine) => cheer(mine, 1, settings, WED))).toEqual(['', "That's your 2 for today 🎉", ''])
    expect(cheer([], 3, settings, WED)).toBe("That's your 2 for today 🎉")
    expect(cheer([monday, monday, monday, monday, today], 1, settings, WED)).toBe("That's your 6 for this week 🎉")
    expect(cheer([today], 1, { ...settings, daily_goal: 0 }, WED)).toBe('')
  })
})
