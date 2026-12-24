/** Time helpers for routines (unit tested in time.test.ts); days and streaks come from core. */

import { localDate } from '../../../core/days'

export * from '../../../core/days'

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
