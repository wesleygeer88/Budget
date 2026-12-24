import { formatDue, parseDue, todayLocal } from './dates'
import type { Settings, Task, TaskReminder } from './model'

/** When a reminder goes off: so many minutes before the task's time, or at a day and time of its own. */
export type When = Pick<TaskReminder, 'minutes' | 'at'>
type Timed = Pick<Task, 'due_date' | 'due_time'>

/** A moment on this clock as YYYY-MM-DDTHH:MM, so two of them compare as text. */
const clock = (d: Date) => `${todayLocal(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
const plus = (at: string, minutes: number) => {
  const d = new Date(at)
  d.setMinutes(d.getMinutes() + minutes)
  return clock(d)
}
const before = (minutes: number): When => ({ minutes, at: null })

const AHEAD = /^(?:(\d+) ?(?:weeks?|wks?|w))? ?(?:(\d+) ?(?:days?|d))? ?(?:(\d+) ?(?:hours?|hrs?|h))? ?(?:(\d+) ?(?:minutes?|mins?|m))?(?: (?:before|ahead|early))?$/

/**
 * Reads "30 min before", "2h30m", "at the time", "tomorrow 9am", "in 2 hours", or a time by itself: that's on the
 * task's own day, or else the next time it's that late. Null when it isn't a reminder.
 */
export function parseReminder(text: string, day: string | null, now = new Date()): When | null {
  const s = text.trim().toLowerCase().replace(/\s+/g, ' ')
  if (s === 'at the time') return before(0)
  const m = s.match(AHEAD)
  if (m?.slice(1).some(Boolean)) {
    const [w, d, h, min] = m.slice(1).map((n) => Number(n ?? 0))
    const minutes = ((w * 7 + d) * 24 + h) * 60 + min
    return minutes <= 40320 ? before(minutes) : null
  }
  const today = todayLocal(now)
  const at = (date: string, time: string): When => ({ minutes: null, at: `${date}T${time}` })
  const alone = parseDue(`${today} ${s}`, today, now)
  if (alone?.time && !alone.recurrence) {
    if (day && day >= today) return at(day, alone.time)
    const next = `${today}T${alone.time}`
    return next > clock(now) ? at(today, alone.time) : { minutes: null, at: plus(next, 24 * 60) }
  }
  const due = parseDue(s, today, now)
  return due?.time && !due.recurrence ? at(due.date, due.time) : null
}

/** "At the time", "30 min before", "1 h 30 min before", "2 days before", "Tomorrow 9 AM". */
export function reminderWords({ minutes, at }: When, today: string): string {
  if (at) return formatDue(at.slice(0, 10), at.slice(11), today).label
  if (!minutes) return 'At the time'
  const many = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`
  if (minutes % 10080 === 0) return `${many(minutes / 10080, 'week')} before`
  if (minutes % 1440 === 0) return `${many(minutes / 1440, 'day')} before`
  if (minutes % 60 === 0) return `${many(minutes / 60, 'hour')} before`
  return `${minutes > 60 ? `${Math.floor(minutes / 60)} h ` : ''}${minutes % 60} min before`
}

/** When it goes off, as YYYY-MM-DDTHH:MM; null when it counts from a time the task doesn't have. */
export const goesOff = ({ minutes, at }: When, t: Timed): string | null => at ?? (t.due_date && t.due_time ? plus(`${t.due_date}T${t.due_time}`, -minutes!) : null)

/** Whether it's still to come: one with a day of its own is over after that day. */
export const stillOn = (r: When, today: string) => !r.at || r.at.slice(0, 10) >= today

/**
 * What to remind of now: for each task the newest reminder that went off. One before the task's time counts until half
 * an hour after that time, one with a time of its own for the rest of that day. So opening the app late still shows it.
 */
export function remindNow(tasks: Task[], reminders: TaskReminder[], { remind_before }: Settings, me: string | null, now = new Date()): { task: Task; at: string; until: string }[] {
  const time = clock(now)
  return tasks.flatMap((task) => {
    const mine: When[] = reminders.filter((r) => r.task_id === task.id)
    if (remind_before !== null && (!task.assignee || task.assignee === me)) mine.push(before(remind_before))
    const due = mine.flatMap((r) => {
      const at = goesOff(r, task)
      if (!at || at > time) return []
      const until = r.at ? `${at.slice(0, 10)}T23:59` : plus(`${task.due_date}T${task.due_time}`, 30)
      // No news to someone who gave it that time only after that.
      const known = !r.at && task.updated_by === me && at <= clock(new Date(task.updated_at))
      return time > until || known ? [] : [{ task, at, until }]
    })
    return due.length ? [due.reduce((a, b) => (b.at > a.at ? b : a))] : []
  })
}
