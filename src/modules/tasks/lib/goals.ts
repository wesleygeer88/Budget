import { addDays, bestStreak, EVERY_DAY, localDate, streak, weekday } from '../../../core/days'
import type { Settings } from './model'

/** Something that got done: when, in which project, and how many. */
export type Done = [at: string, project_id: string | null, n: number]

/** What got done in a day or a week. */
export interface Span {
  /** Its first day. */
  from: string
  n: number
  /** By project (null = Inbox), most first. */
  parts: [project_id: string | null, n: number][]
}

export interface Progress {
  today: number
  week: number
  /** The last 7 days and the last 4 weeks, oldest first. The last one is today, or this week. */
  days: Span[]
  weeks: Span[]
  /** Days and weeks in a row that the goal was reached: now, and the most ever. */
  dayStreak: { now: number; best: number }
  weekStreak: { now: number; best: number }
}

/** Weeks start on Monday, as everywhere in the app. */
export const mondayOf = (date: string) => addDays(date, -((weekday(date) + 6) % 7))

export function progress(done: Done[], { daily_goal, weekly_goal, days_off }: Settings, today: string): Progress {
  const byDay = new Map<string, Map<string | null, number>>()
  const byWeek = new Map<string, Map<string | null, number>>()
  for (const [at, project, n] of done) {
    const day = localDate(new Date(at))
    for (const [spans, key] of [[byDay, day], [byWeek, mondayOf(day)]] as const) {
      const span = spans.get(key) ?? new Map()
      spans.set(key, span.set(project, (span.get(project) ?? 0) + n))
    }
  }
  const spanAt = (spans: typeof byDay, from: string): Span => {
    const parts = [...(spans.get(from) ?? [])].sort((a, b) => b[1] - a[1])
    return { from, n: parts.reduce((a, [, n]) => a + n, 0), parts }
  }
  const reached = (spans: typeof byDay, goal: number) => new Set(goal ? [...spans.keys()].filter((from) => spanAt(spans, from).n >= goal) : [])
  const goodDays = reached(byDay, daily_goal)
  const goodWeeks = reached(byWeek, weekly_goal)
  const monday = mondayOf(today)
  const days = Array.from({ length: 7 }, (_, i) => spanAt(byDay, addDays(today, i - 6)))
  const weeks = Array.from({ length: 4 }, (_, i) => spanAt(byWeek, addDays(monday, 7 * (i - 3))))
  const counted = EVERY_DAY & ~days_off
  return {
    today: days[6].n,
    week: weeks[3].n,
    days,
    weeks,
    dayStreak: { now: streak(goodDays, counted, today), best: bestStreak(goodDays, counted) },
    weekStreak: {
      // This week only counts once it's there; until then the streak is what it was.
      now: weeksInARow(goodWeeks, goodWeeks.has(monday) ? monday : addDays(monday, -7)),
      best: Math.max(0, ...[...goodWeeks].map((w) => weeksInARow(goodWeeks, w))),
    },
  }
}

function weeksInARow(good: Set<string>, last: string): number {
  let n = 0
  for (let w = last; good.has(w); w = addDays(w, -7)) n++
  return n
}

/** What to add to "1 task completed" when that made you reach a goal. `mine`: when the ones before it were done. */
export function cheer(mine: string[], added: number, { daily_goal, weekly_goal }: Settings, today: string): string {
  const now = (from: string) => mine.filter((at) => localDate(new Date(at)) >= from).length + added
  const reached = (n: number, goal: number) => goal > 0 && n >= goal && n - added < goal
  if (reached(now(mondayOf(today)), weekly_goal)) return `That's your ${weekly_goal} for this week 🎉`
  if (reached(now(today), daily_goal)) return `That's your ${daily_goal} for today 🎉`
  return ''
}
