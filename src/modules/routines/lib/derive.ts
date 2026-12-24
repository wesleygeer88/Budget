import type { Break, Routine, Run, Step } from './model'
import { addDays, addToTime, bestStreak, hasDay, localDate, minutesOf, streak, weekday, type DayOff } from './time'

/** Planned total for a list of steps, in seconds. */
export const totalSec = (steps: Step[]) => steps.reduce((a, s) => a + s.duration_sec, 0)

/** "1 step", "4 steps" */
export const stepCount = (n: number) => `${n} ${n === 1 ? 'step' : 'steps'}`

export const scheduledOn = (r: Routine, date: string) => !r.archived && hasDay(r.days_mask, weekday(date))

/** The day it was made, on this person's calendar. */
export const madeOn = (r: Routine) => localDate(new Date(r.created_at))

/** Runs a person did (everyone's when `who` is null). */
export const runsBy = (runs: Run[], who: string | null) => (who ? runs.filter((r) => r.run_by === who) : runs)

/** Runs that count for a person: what they did, and of the routines where one of us is enough also what the other did. */
export function runsFor(runs: Run[], who: string | null, routines: Routine[]): Run[] {
  if (!who) return runs
  const either = new Set(routines.filter((r) => r.either && !r.owner).map((r) => r.id))
  return runs.filter((x) => x.run_by === who || (x.routine_id !== null && either.has(x.routine_id)))
}

/** Marked as done instead of played: it says nothing about how long it took, or at what time. */
export const byHand = (run: Run) => !run.actual_sec && run.started_at === run.finished_at

/** When someone else already finished it that day. */
export const doneByOther = (runs: Run[], r: Routine, me: string | null, date: string): Run | undefined =>
  r.owner ? undefined : runs.find((x) => x.routine_id === r.id && x.local_date === date && x.status === 'done' && x.run_by !== me)

/** Local dates on which this routine was finished. */
export function doneDates(runs: Run[], routineId: string): Set<string> {
  return new Set(runs.filter((r) => r.routine_id === routineId && r.status === 'done').map((r) => r.local_date))
}

/** A person's breaks from one routine (everyone's when `who` is null). */
export const breaksOf = (breaks: Break[], r: Routine, who: string | null) => breaks.filter((b) => b.routine_id === r.id && (!who || b.who === who))

export const covers = (b: Break, date: string) => b.from_date <= date && date <= b.to_date

/** The break a person is on now, if any; when several overlap, the one that lasts longest. */
export const breakNow = (breaks: Break[], r: Routine, who: string | null, today: string): Break | undefined =>
  breaksOf(breaks, r, who)
    .filter((b) => covers(b, today))
    .sort((a, b) => b.to_date.localeCompare(a.to_date))[0]

/** The days off in a list of breaks. */
export const daysOff =
  (breaks: Break[]): DayOff =>
  (date) =>
    breaks.some((b) => covers(b, date))

export function streaks(runs: Run[], r: Routine, today: string, off?: DayOff) {
  const dates = doneDates(runs, r.id)
  return { current: streak(dates, r.days_mask, today, off), best: bestStreak(dates, r.days_mask, off) }
}

/**
 * Of the days it was planned from one day to another (today only once it's done), how many it was finished.
 * Days it was done anyway count too; days off don't, unless it was done.
 */
export function completionRate(runs: Run[], r: Routine, from: string, to: string, today: string, off: DayOff = () => false): { done: number; scheduled: number } {
  const dates = doneDates(runs, r.id)
  const created = madeOn(r)
  let done = 0
  let scheduled = 0
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (dates.has(d)) {
      done++
      scheduled++
    } else if (d < today && d >= created && hasDay(r.days_mask, weekday(d)) && !off(d)) scheduled++
  }
  return { done, scheduled }
}

export type TodayState = 'done' | 'partial' | 'now' | 'later' | 'missed' | 'anytime' | 'off'

/** Where a routine stands today for this person. `nowMin` is minutes since midnight. */
export function todayState(r: Routine, steps: Step[], runs: Run[], today: string, nowMin: number, off = false): TodayState {
  const mine = runs.filter((x) => x.routine_id === r.id && x.local_date === today)
  if (mine.some((x) => x.status === 'done')) return 'done'
  if (off) return 'off'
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
