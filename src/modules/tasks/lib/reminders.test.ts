import { describe, expect, it } from 'vitest'
import type { Settings, Task, TaskReminder } from './model'
import { goesOff, parseReminder, reminderWords, remindNow, stillOn } from './reminders'

const TODAY = '2026-12-23'
const at = (time: string, day = TODAY) => new Date(`${day}T${time}`)

describe('reading a reminder', () => {
  const read = (s: string, day: string | null = null) => parseReminder(s, day, at('11:00'))

  it('so long before', () => {
    const minutes = (s: string) => read(s)?.minutes
    expect(['0m', 'at the time', '30m', '30 min before', '1h', '2h30m', '2 h 30 min', '1 hour before', '1d', '2 days before', '1 week before'].map(minutes)).toEqual([0, 0, 30, 30, 60, 150, 150, 60, 1440, 2880, 10080])
  })

  it('at a day and time of its own', () => {
    expect(read('tomorrow 9am')).toEqual({ minutes: null, at: '2026-12-24T09:00' })
    expect(read('sat at noon')?.at).toBe('2026-12-26T12:00')
    expect(read('dec 30 15:30')?.at).toBe('2026-12-30T15:30')
    expect(read('in 2 hours')?.at).toBe('2026-12-23T13:00')
  })

  it("a time by itself is on the task's day, or the next time it's that late", () => {
    expect(read('9am', '2026-12-26')?.at).toBe('2026-12-26T09:00')
    expect(read('3pm')?.at).toBe('2026-12-23T15:00')
    expect(read('9am')?.at).toBe('2026-12-24T09:00')
    // The task is late: its own day is no use any more.
    expect(read('3pm', '2026-12-20')?.at).toBe('2026-12-23T15:00')
  })

  it('leaves the rest alone', () => {
    for (const s of ['', '!!', 'important', 'tomorrow', '30', 'every day 9am', '99999h', 'before']) expect(read(s), s).toBeNull()
  })

  it('says it in words', () => {
    expect([0, 10, 60, 90, 120, 1440, 4320, 10080].map((minutes) => reminderWords({ minutes, at: null }, TODAY))).toEqual([
      'At the time', '10 min before', '1 hour before', '1 h 30 min before', '2 hours before', '1 day before', '3 days before', '1 week before',
    ])
    expect(reminderWords({ minutes: null, at: '2026-12-24T09:00' }, TODAY)).toBe('Tomorrow 9 AM')
  })
})

describe('when it goes off', () => {
  const settings: Settings = { daily_goal: 5, weekly_goal: 25, days_off: 65, remind_before: 10 }
  const task = (t: Partial<Task>) => ({ id: 'dentist', content: 'Dentist', due_date: TODAY, due_time: '15:00', assignee: null, updated_by: 'ann', updated_at: '2026-12-01T10:00:00.000Z', ...t }) as Task
  const mine = (r: Partial<TaskReminder>): TaskReminder => ({ id: 'r', task_id: 'dentist', minutes: null, at: null, ...r })
  const now = (time: string, tasks = [task({})], reminders: TaskReminder[] = [], s = settings, day = TODAY) => remindNow(tasks, reminders, s, 'will', at(time, day)).map((r) => r.at)

  it('the usual one, from so long before until half an hour after', () => {
    expect(goesOff({ minutes: 10, at: null }, task({}))).toBe('2026-12-23T14:50')
    expect(goesOff({ minutes: 60, at: null }, { due_date: TODAY, due_time: '00:30' })).toBe('2026-12-22T23:30')
    expect(['14:49', '14:50', '15:30', '15:31'].map((t) => now(t).length)).toEqual([0, 1, 1, 0])
    expect(now('15:00', [task({ due_time: null })])).toEqual([])
    expect(now('15:00', undefined, undefined, { ...settings, remind_before: null })).toEqual([])
  })

  it("yours and nobody's, not the other person's, unless you put a reminder on it", () => {
    expect(now('15:00', [task({ assignee: 'will' })])).toHaveLength(1)
    expect(now('15:00', [task({ assignee: 'ann' })])).toEqual([])
    expect(now('15:00', [task({ assignee: 'ann' })], [mine({ minutes: 30 })])).toEqual(['2026-12-23T14:30'])
  })

  it('only the newest of several, and one from yesterday still this morning', () => {
    const both = [mine({ minutes: 60 }), mine({ minutes: 1440 })]
    expect(now('09:00', undefined, both)).toEqual(['2026-12-22T15:00'])
    expect(now('14:20', undefined, both)).toEqual(['2026-12-23T14:00'])
    expect(now('14:55', undefined, both)).toEqual(['2026-12-23T14:50'])
  })

  it('one with a time of its own counts for the rest of that day, also without a date', () => {
    const own = [mine({ at: '2026-12-23T09:00' })]
    const undated = [task({ due_date: null, due_time: null })]
    expect(['08:59', '09:00', '21:00'].map((t) => now(t, undated, own).length)).toEqual([0, 1, 1])
    expect(now('09:00', undated, own, settings, '2026-12-24')).toEqual([])
    expect([stillOn(own[0], TODAY), stillOn(own[0], '2026-12-24'), stillOn(mine({ minutes: 5 }), TODAY)]).toEqual([true, false, true])
  })

  it('says nothing to someone who set the time after that', () => {
    const changed = { updated_by: 'will', updated_at: at('14:55').toISOString() }
    expect(now('14:55', [task(changed)])).toEqual([])
    expect(now('14:55', [task({ ...changed, updated_by: 'ann' })])).toHaveLength(1)
    expect(now('15:00', [task({ ...changed })], [mine({ minutes: 0 })])).toHaveLength(1)
  })
})
