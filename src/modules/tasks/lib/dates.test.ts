import { describe, expect, it } from 'vitest'
import { findDue, formatDue, nextDue, parseDue, describeRecurrence } from './dates'
import { listLines, parseQuickAdd, shortName } from './quickAdd'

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
    ['tomorrow 5 p.m.', '2026-12-10', '17:00'],
    ['tonight', '2026-12-09', '20:00'],
    ['fri night', '2026-12-11', '20:00'],
    ['end of month', '2026-12-31'],
    ['mid january', '2027-01-15'],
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
    for (const s of ['milk', '5', 'feb 30', 'call mom', 'every banana', 'every 5', 'every 5th tuesday morning meeting', 'after lunch', '10 a', ''])
      expect(parseDue(s, T), s).toBeNull()
  })
  it('counts minutes and hours from now', () => {
    const now = new Date(2026, 11, 9, 22, 45)
    expect(parseDue('in 30 min', T, now)).toMatchObject({ date: '2026-12-09', time: '23:15' })
    expect(parseDue('in 2 hours', T, now)).toMatchObject({ date: '2026-12-10', time: '00:45' })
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
    ['after 10 days', '2026-12-09', 'every! 10 days'],
    ['every 3rd day', '2026-12-09', 'every 3 days'],
    ['every 3 weeks on mon', '2026-12-14', 'every 3 weeks on Mon'],
    ['every other week on tue, thu', '2026-12-10', 'every other Tue, Thu'],
    ['every other month on the 15th', '2026-12-15', 'every other month on the 15th'],
    ['every 6 months on the last day', '2026-12-31', 'every 6 months on the last day'],
    ['quarterly', '2026-12-09', 'every 3 months'],
    ['every quarter on the 1st', '2027-01-01', 'every 3 months on the 1st'],
    ['every 1st and 15th', '2026-12-15', 'every 1st and 15th'],
    ['every 2, 15, 27', '2026-12-15', 'every 2nd, 15th and 27th'],
    ['every 2nd saturday', '2026-12-12', 'every 2nd Sat'],
    ['every last friday of the month', '2026-12-25', 'every last Fri'],
    ['every month on the 3rd wed', '2026-12-16', 'every 3rd Wed'],
    ['every first workday', '2027-01-01', 'every first workday'],
    ['every last workday', '2026-12-31', 'every last workday'],
    ['every 3 workdays', '2026-12-09', 'every 3 workdays'],
    ['every other workday', '2026-12-09', 'every 2 workdays'],
    ['every jan 14, apr 14 and jun 15', '2027-01-14', 'every Jan 14, Apr 14, Jun 15'],
    ['every 4th thu of november', '2027-11-25', 'every 4th Thu of Nov'],
    ['every other year', '2026-12-09', 'every 2 years'],
    ['every other year on mar 3', '2027-03-03', 'every other year on Mar 3'],
    ['every morning', '2026-12-09', 'every day'],
    ['every mon starting feb 1', '2027-02-01', 'every Mon'],
    ['every day until dec 24', '2026-12-09', 'every day until Dec 24 2026'],
    ['every tue at 7am for 3 weeks', '2026-12-15', 'every Tue until Dec 29 2026'],
  ]
  for (const [text, first, desc] of cases) {
    it(text, () => {
      const d = parseDue(text, T)
      expect(d?.recurrence).toBeDefined()
      expect(d?.date).toBe(first)
      expect(describeRecurrence(d!.recurrence!)).toBe(desc)
      // What's shown can be typed back in and means the same.
      expect(parseDue(desc, T)?.recurrence).toEqual(d!.recurrence)
    })
  }
  it('"every morning" has a time', () => expect(parseDue('every morning', T)).toMatchObject({ time: '09:00', recurrence: { freq: 'day' } }))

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

  it('a late one goes to the next date after today, never to today again', () => {
    const next = (s: string, due: string) => nextDue(parseDue(s, T)!.recurrence!, due, T)
    expect(next('every day', '2026-12-01')).toBe('2026-12-10')
    expect(next('every monday', '2026-11-30')).toBe('2026-12-14')
    expect(next('every wed', '2026-12-02')).toBe('2026-12-16')
    expect(next('every other friday', '2026-11-13')).toBe('2026-12-11')
  })

  it('done early, it goes to the one after', () => {
    expect(nextDue(parseDue('every other month on the 15th', T)!.recurrence!, '2026-12-15', T)).toBe('2027-02-15')
    expect(nextDue(parseDue('every 1st and 15th', T)!.recurrence!, '2026-12-15', T)).toBe('2027-01-01')
    expect(nextDue(parseDue('every 5th sat', T)!.recurrence!, '2027-01-30', T)).toBe('2027-05-29')
    expect(nextDue(parseDue('every 3 workdays', T)!.recurrence!, '2026-12-09', T)).toBe('2026-12-14')
    expect(nextDue(parseDue('every last workday', T)!.recurrence!, '2026-12-31', T)).toBe('2027-01-29')
    expect(nextDue(parseDue('every jan 14, apr 14', T)!.recurrence!, '2027-01-14', T)).toBe('2027-04-14')
    expect(nextDue(parseDue('every feb 29', T)!.recurrence!, '2028-02-29', T)).toBe('2032-02-29')
  })

  it('"every month" from the 31st stays at the end of the month', () => {
    const r = parseDue('every month', '2026-12-31')!.recurrence!
    expect(nextDue(r, '2027-01-31', '2027-01-31')).toBe('2027-02-28')
    expect(nextDue(r, '2027-02-28', '2027-02-28')).toBe('2027-03-31')
  })

  it('stops after the last date', () => {
    const r = parseDue('every monday until dec 21', T)!.recurrence!
    expect(nextDue(r, '2026-12-14', T)).toBe('2026-12-21')
    expect(nextDue(r, '2026-12-21', T)).toBeNull()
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
    for (const s of [
      'Read chapter 3/4 of the book club pick',
      'Buy 1/2 gallon of milk',
      '1/2 gallon of milk',
      'Paint the 2nd floor bathroom',
      '2nd coat of paint',
      'Drink 8 a day',
      'Thank every person who came',
    ])
      expect(findDue(s, T), s).toBeNull()
  })
  it('takes a short date where a person would mean one', () => {
    expect(findDue('Pay rent 1/15', T)?.due.date).toBe('2027-01-15')
    expect(findDue('1/15 dentist', T)?.due.date).toBe('2027-01-15')
    expect(findDue('Dentist 1/15 at 3pm with Allie', T)?.due).toMatchObject({ date: '2027-01-15', time: '15:00' })
    expect(findDue('Return the tent by 1/15 to Bob', T)?.due.date).toBe('2027-01-15')
    expect(findDue('Pay rent the 1st', T)?.due.date).toBe('2027-01-01')
    expect(parseQuickAdd('Pay rent 1/15 #Home p1', T).due?.due.date).toBe('2027-01-15')
    expect(findDue('Take vitamins every other month on the 15th until jan 5 2028 at 5pm', T)?.due.recurrence).toMatchObject({ freq: 'month' })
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
  it('drops the "on" before a date, and keeps any other', () => {
    expect(parseQuickAdd('Dentist on friday', T).content).toBe('Dentist')
    expect(parseQuickAdd('Pay the deposit by tomorrow p1', T).content).toBe('Pay the deposit')
    expect(parseQuickAdd('Decide what to work on', T).content).toBe('Decide what to work on')
    expect(parseQuickAdd('Find out when the rent is due #Home', T).content).toBe('Find out when the rent is due')
  })
  it('keeps "#2" and "+1" in the name when nothing is called that', () => {
    const knows = (sign: string, name: string) => sign + name === '#Home'
    expect(parseQuickAdd('Party for us +1 #Home', T, { knows })).toMatchObject({ content: 'Party for us +1', project: 'Home', unknown: ['+1'], place: ['#Home'] })
    expect(parseQuickAdd('Buy #2 pencils', T, { knows })).toMatchObject({ content: 'Buy #2 pencils', unknown: ['#2'], place: [] })
  })
})

describe('changing the name of a task', () => {
  const change = (was: string, text: string) => parseQuickAdd(text, T, { was })
  it('takes a date that was added', () => {
    expect(change('Call the bank', 'Call the bank tomorrow 3pm')).toMatchObject({ content: 'Call the bank', due: { due: { date: '2026-12-10', time: '15:00' } } })
    expect(change('Call the bank', 'Tomorrow call the bank').content).toBe('call the bank')
    expect(change('Monday meeting', 'Monday meeting tomorrow')).toMatchObject({ content: 'Monday meeting', due: { due: { date: '2026-12-10' } } })
  })
  it('leaves the words that were there', () => {
    for (const [was, text] of [
      ['Monday newsleter', 'Monday newsletter'],
      ['Read @home p1 #3', 'Read it @home p1 #3'],
      ['Ideas {jan 5} !30m', 'More ideas {jan 5} !30m'],
      ['Pay rent', 'Pay the rent'],
    ])
      expect(change(was, text), text).toEqual({ content: text, labels: [], reminders: [], unknown: [], place: [] })
  })
  it('counts an old word together with new ones', () => {
    expect(change('Dentist monday', 'Dentist monday at 5pm')).toMatchObject({ content: 'Dentist', due: { due: { date: '2026-12-14', time: '17:00' } } })
  })
  it('takes everything else that was added', () => {
    expect(change('Mulch', 'Mulch #Garden /Beds @errand p2 +Ann {jan 5} !30m')).toMatchObject({
      content: 'Mulch',
      project: 'Garden',
      section: 'Beds',
      labels: ['errand'],
      priority: 2,
      assignee: 'Ann',
      deadline: '2027-01-05',
      reminders: ['30m'],
    })
  })
})

describe('a pasted list', () => {
  it('drops blank lines, bullets, numbers and boxes', () => {
    expect(listLines('Milk\r\n\n- Eggs\n* Apples p2\n• Pears\n1. Bread\n2) Butter\n[ ] Jam\n- [x] Tea\n☐ Rice')).toEqual(['Milk', 'Eggs', 'Apples p2', 'Pears', 'Bread', 'Butter', 'Jam', 'Tea', 'Rice'])
    expect(listLines('2 lb of flour')).toEqual(['2 lb of flour'])
  })
})

describe('a very long name', () => {
  it('becomes the beginning, and all of it goes in the description', () => {
    expect(shortName('Call the plumber')).toEqual({ content: 'Call the plumber', rest: '' })
    const email = 'Dear neighbors, '.repeat(40).trim()
    const { content, rest } = shortName(email)
    expect(rest).toBe(email)
    expect(content).toMatch(/^Dear neighbors, .*[a-z,]…$/)
    expect(content.length).toBeLessThanOrEqual(121)
    expect(shortName('x'.repeat(600)).content).toBe(`${'x'.repeat(120)}…`)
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
