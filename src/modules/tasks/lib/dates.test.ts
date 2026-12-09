import { describe, expect, it } from 'vitest'
import { findDue, formatDue, nextDue, parseDue, describeRecurrence } from './dates'
import { parseQuickAdd } from './quickAdd'

const T = '2026-12-09' // a Wednesday

describe('parseDue', () => {
  const cases: [string, string, string?][] = [
    ['today', '2026-12-09'],
    ['tomorrow', '2026-12-10'],
    ['tmr at 5pm', '2026-12-10', '17:00'],
    ['friday', '2026-12-11'],
    ['wed', '2026-12-09'],
    ['next wed', '2026-12-16'],
    ['next week', '2026-12-14'],
    ['this weekend', '2026-12-12'],
    ['next month', '2027-01-01'],
    ['in 3 days', '2026-12-12'],
    ['in 2 weeks', '2026-12-23'],
    ['in a month', '2027-01-09'],
    ['dec 25', '2026-12-25'],
    ['Dec 1', '2027-12-01'],
    ['25 december', '2026-12-25'],
    ['jan 5 2028', '2028-01-05'],
    ['1/15', '2027-01-15'],
    ['2027-03-04', '2027-03-04'],
    ['the 20th', '2026-12-20'],
    ['5th', '2027-01-05'],
    ['5pm', '2026-12-09', '17:00'],
    ['on monday at 9:30am', '2026-12-14', '09:30'],
    ['17:45 tomorrow', '2026-12-10', '17:45'],
    ['tomorrow noon', '2026-12-10', '12:00'],
  ]
  for (const [text, date, time] of cases) {
    it(text, () => {
      const d = parseDue(text, T)
      expect(d?.date).toBe(date)
      expect(d?.time).toBe(time)
      expect(d?.recurrence).toBeUndefined()
    })
  }
  it('rejects non-dates', () => {
    for (const s of ['milk', '5', 'feb 30', 'call mom', 'every banana', '']) expect(parseDue(s, T)).toBeNull()
  })
})

describe('repeating', () => {
  const cases: [string, string, string][] = [
    ['every day', '2026-12-09', 'every day'],
    ['daily', '2026-12-09', 'every day'],
    ['every monday', '2026-12-14', 'every Mon'],
    ['every mon, fri', '2026-12-11', 'every Mon, Fri'],
    ['every tue and thu at 7am', '2026-12-10', 'every Tue, Thu'],
    ['every weekday', '2026-12-09', 'every weekday'],
    ['every other friday', '2026-12-11', 'every other Fri'],
    ['every 2 weeks', '2026-12-09', 'every 2 weeks'],
    ['every month', '2026-12-09', 'every month'],
    ['every 1st', '2027-01-01', 'every 1st'],
    ['every 15th', '2026-12-15', 'every 15th'],
    ['every last day', '2026-12-31', 'every last day'],
    ['every year', '2026-12-09', 'every year'],
    ['every mar 3', '2027-03-03', 'every Mar 3'],
    ['every! 3 days', '2026-12-09', 'every! 3 days'],
  ]
  for (const [text, first, desc] of cases) {
    it(text, () => {
      const d = parseDue(text, T)
      expect(d?.recurrence).toBeDefined()
      expect(d?.date).toBe(first)
      expect(describeRecurrence(d!.recurrence!)).toBe(desc)
    })
  }

  it('moves to the next date when completed', () => {
    const r = (s: string) => parseDue(s, T)!.recurrence!
    expect(nextDue(r('every day'), T, T)).toBe('2026-12-10')
    expect(nextDue(r('every monday'), '2026-12-14', T)).toBe('2026-12-21')
    expect(nextDue(r('every mon, fri'), '2026-12-11', T)).toBe('2026-12-14')
    expect(nextDue(r('every weekday'), '2026-12-11', T)).toBe('2026-12-14')
    expect(nextDue(r('every other friday'), '2026-12-11', T)).toBe('2026-12-25')
    expect(nextDue(r('every month'), '2026-01-31', '2026-01-31')).toBe('2026-02-28')
    expect(nextDue(r('every 15th'), '2026-12-15', T)).toBe('2027-01-15')
    expect(nextDue(r('every last day'), '2026-12-31', T)).toBe('2027-01-31')
    expect(nextDue(r('every mar 3'), '2027-03-03', T)).toBe('2028-03-03')
    expect(nextDue(r('every! 3 days'), '2026-12-01', T)).toBe('2026-12-12')
  })

  it('never moves an overdue task into the past', () => {
    const r = parseDue('every day', T)!.recurrence!
    expect(nextDue(r, '2026-12-01', T)).toBe(T)
    const w = parseDue('every monday', T)!.recurrence!
    expect(nextDue(w, '2026-11-30', T)).toBe('2026-12-14')
  })
})

describe('findDue in free text', () => {
  it('finds the longest phrase', () => {
    const f = findDue('Call mom tomorrow at 5pm', T)!
    expect(f.due.date).toBe('2026-12-10')
    expect(f.due.time).toBe('17:00')
    expect('Call mom tomorrow at 5pm'.slice(f.start, f.end)).toBe('tomorrow at 5pm')
  })
  it('leaves ordinary words alone', () => {
    expect(findDue('Fix the sun shade', T)).toBeNull()
    expect(findDue('Pay 5 bills', T)).toBeNull()
    expect(findDue('Ask Tom about the car', T)).toBeNull()
  })
  it('finds repeating schedules', () => {
    const f = findDue('Take out trash every tuesday', T)!
    expect(f.due.recurrence?.weekdays).toEqual([2])
  })
})

describe('quick add', () => {
  it('pulls out project, section, labels, priority, person and date', () => {
    const q = parseQuickAdd('Pay water bill tomorrow 5pm #Home /Bills @errand p1 +Allie', T)
    expect(q.content).toBe('Pay water bill')
    expect(q.project).toBe('Home')
    expect(q.section).toBe('Bills')
    expect(q.labels).toEqual(['errand'])
    expect(q.priority).toBe(1)
    expect(q.assignee).toBe('Allie')
    expect(q.due?.due.date).toBe('2026-12-10')
  })
  it('can ignore the date', () => {
    const q = parseQuickAdd('Read Monday Morning book', T, { noDate: true })
    expect(q.content).toBe('Read Monday Morning book')
    expect(q.due).toBeUndefined()
  })
  it('drops a dangling "on"', () => {
    expect(parseQuickAdd('Dentist on friday', T).content).toBe('Dentist')
  })
})

describe('formatDue', () => {
  it('labels relative days', () => {
    expect(formatDue('2026-12-08', null, T)).toEqual({ label: 'Yesterday', tone: 'overdue' })
    expect(formatDue(T, '17:00', T)).toEqual({ label: 'Today 5 PM', tone: 'today' })
    expect(formatDue('2026-12-12', null, T).label).toBe('Saturday')
    expect(formatDue('2027-01-02', null, T).label).toBe('Jan 2 2027')
  })
})
