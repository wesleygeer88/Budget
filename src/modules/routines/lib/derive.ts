import type { Routine, Run, Step } from './model'
import { addDays, addToTime, bestStreak, hasDay, localDate, minutesOf, streak, weekday } from './time'

/** Planned total for a list of steps, in seconds. */
export const totalSec = (steps: Step[]) => steps.reduce((a, s) => a + s.duration_sec, 0)

/** "1 step", "4 steps" */
export const stepCount = (n: number) => `${n} ${n === 1 ? 'step' : 'steps'}`

export const scheduledOn = (r: Routine, date: string) => !r.archived && hasDay(r.days_mask, weekday(date))

/** The day it was made, on this person's calendar. */
export const madeOn = (r: Routine) => localDate(new Date(r.created_at))

/** Runs that count for a person (everyone's when `who` is null). */
export const runsFor = (runs: Run[], who: string | null) => (who ? runs.filter((r) => r.run_by === who) : runs)

/** Local dates on which this routine was finished. */
export function doneDates(runs: Run[], routineId: string): Set<string> {
  return new Set(runs.filter((r) => r.routine_id === routineId && r.status === 'done').map((r) => r.local_date))
}

export function streaks(runs: Run[], r: Routine, today: string) {
  const dates = doneDates(runs, r.id)
  return { current: streak(dates, r.days_mask, today), best: bestStreak(dates, r.days_mask) }
}

/** Of the days it was planned in the last `days` days (today only once it's done), how many it was finished; days it was done anyway count too. */
export function completionRate(runs: Run[], r: Routine, today: string, days = 30): { done: number; scheduled: number } {
  const dates = doneDates(runs, r.id)
  const created = madeOn(r)
  let done = 0
  let scheduled = 0
  for (let i = 0; i < days; i++) {
    const d = addDays(today, -i)
    if (dates.has(d)) {
      done++
      scheduled++
    } else if (i > 0 && d >= created && hasDay(r.days_mask, weekday(d))) scheduled++
  }
  return { done, scheduled }
}

export type TodayState = 'done' | 'partial' | 'now' | 'later' | 'missed' | 'anytime'

/** Where a routine stands today for this person. `nowMin` is minutes since midnight. */
export function todayState(r: Routine, steps: Step[], runs: Run[], today: string, nowMin: number): TodayState {
  const mine = runs.filter((x) => x.routine_id === r.id && x.local_date === today)
  if (mine.some((x) => x.status === 'done')) return 'done'
  if (mine.length) return 'partial'
  if (!r.start_time) return 'anytime'
  const start = minutesOf(r.start_time)
  const end = start + Math.max(15, Math.round(totalSec(steps) / 60))
  if (nowMin < start) return 'later'
  if (nowMin <= end + 60) return 'now'
  return 'missed'
}

export const finishTime = (r: Routine, steps: Step[]) => (r.start_time ? addToTime(r.start_time, totalSec(steps)) : null)

/** Sort routines by start time, untimed last. */
export const byTime = (a: Routine, b: Routine) =>
  (a.start_time ?? '99:99').localeCompare(b.start_time ?? '99:99') || a.position - b.position

/** For a day's plan: which of several side by side lanes each thing goes in, so things at the same time don't cover each other. */
export function lanes<T>(items: T[], span: (t: T) => [start: number, end: number]): { item: T; lane: number; of: number }[] {
  const sorted = [...items].sort((a, b) => span(a)[0] - span(b)[0] || span(b)[1] - span(a)[1])
  const out: { item: T; lane: number; of: number }[] = []
  let group: typeof out = []
  let ends: number[] = []
  const close = () => {
    for (const g of group) g.of = ends.length
    group = []
    ends = []
  }
  for (const item of sorted) {
    const [start, end] = span(item)
    if (ends.every((e) => e <= start)) close()
    const free = ends.findIndex((e) => e <= start)
    const lane = free < 0 ? ends.length : free
    ends[lane] = end
    const placed = { item, lane, of: 1 }
    group.push(placed)
    out.push(placed)
  }
  close()
  return out
}
