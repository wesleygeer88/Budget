/** Time and schedule helpers for routines (unit tested in time.test.ts). */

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

export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number)
  return localDate(new Date(y, m - 1, d + n))
}

export function weekday(date: string): number {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y, m - 1, d).getDay()
}

/** "5:00" / "1:05:00" for a timer; negative numbers get a leading "+" (time over). */
export function clock(sec: number): string {
  const over = sec < 0
  const s = Math.abs(Math.round(sec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = s % 60
  const body = h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`
  return over ? `+${body}` : body
}

/** "45 sec", "1 min 30 sec", "10 min", "1 hr 20 min". */
export function humanDuration(sec: number): string {
  const s = Math.round(sec)
  if (s < 60) return `${s} sec`
  const totalMin = Math.round(s / 60)
  if (totalMin < 60) {
    const m = Math.floor(s / 60)
    const r = s % 60
    return r && m < 10 ? `${m} min ${r} sec` : `${totalMin} min`
  }
  const h = Math.floor(totalMin / 60)
  const m = totalMin % 60
  return m ? `${h} hr ${m} min` : `${h} hr`
}

/** Short form for step rows: "30s", "5m", "1m 30s", "1h 20m". */
export function shortDuration(sec: number): string {
  const s = Math.round(sec)
  if (s < 60) return `${s}s`
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = s % 60
  if (h) return m ? `${h}h ${m}m` : `${h}h`
  return r ? `${m}m ${r}s` : `${m}m`
}

/** Parse what someone types for a step's length: "5", "5m", "90s", "1:30", "1h 15m", "2 min". Returns seconds or null. */
export function parseDuration(text: string): number | null {
  const t = text.trim().toLowerCase()
  if (!t) return null
  let m = t.match(/^(\d+):(\d{1,2})$/)
  if (m) return Number(m[1]) * 60 + Number(m[2])
  m = t.match(/^(\d+(?:\.\d+)?)$/)
  if (m) return Math.round(Number(m[1]) * 60)
  let total = 0
  let matched = ''
  for (const part of t.matchAll(/(\d+(?:\.\d+)?)\s*(hours|hour|hrs|hr|h|minutes|minute|mins|min|m|seconds|second|secs|sec|s)\b/g)) {
    const n = Number(part[1])
    const u = part[2][0]
    total += u === 'h' ? n * 3600 : u === 'm' ? n * 60 : n
    matched += part[0]
  }
  if (!matched || t.replace(/[\s,]+/g, '').length !== matched.replace(/\s+/g, '').length) return null
  return Math.round(total)
}

/** Minutes since midnight for HH:MM. */
export const minutesOf = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

/** "7:30 AM" */
export function formatTime(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number)
  const ap = h < 12 ? 'AM' : 'PM'
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${ap}`
}

/** "Sun, Jan 3", with the year when it isn't this one. */
export function shortDay(date: string, today = localDate()): string {
  const [y, m, d] = date.split('-').map(Number)
  const year = date.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric'
  return new Date(y, m - 1, d).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year })
}

/** HH:MM plus a number of seconds, wrapping past midnight. */
export function addToTime(hhmm: string, sec: number): string {
  const total = (((minutesOf(hhmm) + Math.round(sec / 60)) % 1440) + 1440) % 1440
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

/** Whether a day was a day off (skipped, or during a break). */
export type DayOff = (date: string) => boolean
const never: DayOff = () => false

/**
 * Scheduled days in a row, ending today (or yesterday, if today isn't done yet), that had a finished run.
 * Days off and days the routine isn't scheduled don't break a streak. `doneDates` are local dates with a finished run.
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
