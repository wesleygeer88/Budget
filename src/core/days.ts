/** Days of the week, dates as YYYY-MM-DD on the person's own calendar, and streaks. Unit tested in days.test.ts. */

export const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
export const EVERY_DAY = 127
export const WEEKDAYS = 0b0111110
export const WEEKENDS = 0b1000001
/** Monday first, like a week planner. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]

export const hasDay = (mask: number, day: number) => (mask & (1 << day)) !== 0
export const toggleDay = (mask: number, day: number) => mask ^ (1 << day)

/** "Every day", "Weekdays", "Weekends", "Mon, Wed, Fri", or "" when not scheduled. */
export function describeDays(mask: number): string {
  if (mask === EVERY_DAY) return 'Every day'
  if (mask === WEEKDAYS) return 'Weekdays'
  if (mask === WEEKENDS) return 'Weekends'
  return WEEK_ORDER.filter((d) => hasDay(mask, d))
    .map((d) => DAY_NAMES[d])
    .join(', ')
}

/** Local calendar date as YYYY-MM-DD. */
export function localDate(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** A date in a year that can be meant, not one still being typed ("0027-01-05"). */
export const sensibleDay = (date: string) => /^(19[5-9]|20\d)\d-/.test(date)

export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number)
  return localDate(new Date(y, m - 1, d + n))
}

export function weekday(date: string): number {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y, m - 1, d).getDay()
}

/** Whether a day was a day off (skipped, or during a break). */
export type DayOff = (date: string) => boolean
const never: DayOff = () => false

/**
 * Days in a row, ending today (or yesterday, if today isn't done yet), on which something got done. Only the days in
 * `daysMask` count (every day when it's 0); others, and days off, don't break a streak but add to it when done anyway.
 */
export function streak(doneDates: Set<string>, daysMask: number, today: string, off: DayOff = never, limit = 3650): number {
  const mask = daysMask || EVERY_DAY
  let n = 0
  let d = today
  if (!doneDates.has(d)) d = addDays(d, -1)
  for (let i = 0; i < limit; i++) {
    if (doneDates.has(d)) n++
    else if (hasDay(mask, weekday(d)) && !off(d)) break
    d = addDays(d, -1)
  }
  return n
}

/** Longest streak over the given dates. */
export function bestStreak(doneDates: Set<string>, daysMask: number, off: DayOff = never): number {
  if (!doneDates.size) return 0
  const mask = daysMask || EVERY_DAY
  const sorted = [...doneDates].sort()
  let best = 0
  let cur = 0
  let d = sorted[0]
  const last = sorted[sorted.length - 1]
  while (d <= last) {
    if (doneDates.has(d)) best = Math.max(best, ++cur)
    else if (hasDay(mask, weekday(d)) && !off(d)) cur = 0
    d = addDays(d, 1)
  }
  return best
}
