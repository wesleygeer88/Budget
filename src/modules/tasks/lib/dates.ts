/**
 * Natural-language due dates and repeating schedules, all on local calendar dates
 * written as "YYYY-MM-DD" (times as 24-hour "HH:MM").
 *
 * parseDue("every mon at 9am", today) -> { date, time, recurrence, string }
 * findDue("Call mom tomorrow 5pm", today) -> the due date plus where it sits in the text
 * nextDue(task due, today) -> where a repeating task goes when it's completed
 */

export interface Recurrence {
  freq: 'day' | 'week' | 'month' | 'year'
  interval: number
  /** 0 = Sunday … 6 = Saturday (weekly schedules). */
  weekdays?: number[]
  /** Day of the month; -1 = last day. */
  monthDay?: number
  /** 1-12, with monthDay, for yearly schedules. */
  month?: number
  /** "every!": count from the day it was completed, not the day it was due. */
  fromCompletion?: boolean
}

export interface Due {
  date: string
  time?: string
  recurrence?: Recurrence
  /** What the person typed, tidied ("every Monday at 9am"). */
  string: string
}

// ---------- calendar arithmetic on YYYY-MM-DD ----------

const toUtc = (d: string) => {
  const [y, m, day] = d.split('-').map(Number)
  return Date.UTC(y, m - 1, day)
}
const fromUtc = (t: number) => new Date(t).toISOString().slice(0, 10)
export const addDays = (d: string, n: number) => fromUtc(toUtc(d) + n * 86400000)
export const weekday = (d: string) => new Date(toUtc(d)).getUTCDay()
export const daysBetween = (a: string, b: string) => Math.round((toUtc(b) - toUtc(a)) / 86400000)
const pad = (n: number) => String(n).padStart(2, '0')
const ymd = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`
const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate()
const parts = (d: string) => d.split('-').map(Number) as [number, number, number]

export function addMonths(d: string, n: number, day?: number): string {
  const [y, m, dd] = parts(d)
  const idx = y * 12 + (m - 1) + n
  const ny = Math.floor(idx / 12)
  const nm = (idx % 12) + 1
  const want = day === undefined ? dd : day
  const dim = daysInMonth(ny, nm)
  return ymd(ny, nm, want === -1 ? dim : Math.min(want, dim))
}

export function todayLocal(now = new Date()): string {
  return ymd(now.getFullYear(), now.getMonth() + 1, now.getDate())
}

const isValidDate = (y: number, m: number, d: number) => m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m)

// ---------- vocabulary ----------

const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6,
  jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11,
  dec: 12, december: 12,
}
const WEEKDAYS: Record<string, number> = {
  sun: 0, sunday: 0, mon: 1, monday: 1, tue: 2, tues: 2, tuesday: 2, wed: 3, weds: 3, wednesday: 3,
  thu: 4, thur: 4, thurs: 4, thursday: 4, fri: 5, friday: 5, sat: 6, saturday: 6,
}
const MONTH_RE = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join('|')
const WD_RE = Object.keys(WEEKDAYS).sort((a, b) => b.length - a.length).join('|')
const NUM_WORDS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 }
const num = (s: string) => NUM_WORDS[s] ?? Number(s)
const NUM_RE = `\\d{1,3}|a|an|one|two|three|four|five|six|seven|eight|nine|ten`
const ORD = `(\\d{1,2})(?:st|nd|rd|th)`
const UNIT_RE = `days?|weeks?|wks?|months?|years?|yrs?`
const unitOf = (u: string): Recurrence['freq'] =>
  u.startsWith('d') ? 'day' : u.startsWith('w') ? 'week' : u.startsWith('m') ? 'month' : 'year'

export const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

// ---------- times ----------

const TIME_PATTERNS: [RegExp, (m: RegExpMatchArray) => string | null][] = [
  [/^(?:at\s+|@\s*)?(\d{1,2})(?::(\d{2}))?\s*(am|pm|a|p)$/, (m) => to24(+m[1], +(m[2] ?? 0), m[3])],
  [/^(?:at\s+|@\s*)?(\d{1,2}):(\d{2})$/, (m) => to24(+m[1], +m[2])],
  [/^(?:at\s+)(\d{1,2})$/, (m) => to24(+m[1], 0, +m[1] >= 1 && +m[1] <= 6 ? 'pm' : undefined)],
  [/^(?:at\s+)?noon$/, () => '12:00'],
  [/^(?:at\s+)?midnight$/, () => '00:00'],
  [/^(?:in the\s+)?morning$/, () => '09:00'],
  [/^(?:in the\s+)?afternoon$/, () => '14:00'],
  [/^(?:in the\s+)?evening$/, () => '18:00'],
]

function to24(h: number, min: number, ap?: string): string | null {
  if (min > 59) return null
  if (ap) {
    if (h < 1 || h > 12) return null
    if (ap.startsWith('p') && h !== 12) h += 12
    if (ap.startsWith('a') && h === 12) h = 0
  } else if (h > 23) return null
  return `${pad(h)}:${pad(min)}`
}

function parseTime(s: string): string | null {
  for (const [re, f] of TIME_PATTERNS) {
    const m = s.match(re)
    if (m) return f(m)
  }
  return null
}

// ---------- single dates ----------

/** The next given weekday on or after `from` (strictly after when `strict`). */
function nextWeekday(from: string, wd: number, strict: boolean): string {
  let diff = (wd - weekday(from) + 7) % 7
  if (strict && diff === 0) diff = 7
  return addDays(from, diff)
}

/** Month + day without a year: this year, or next year once it has passed. */
function upcoming(today: string, m: number, d: number, y?: number): string | null {
  const [ty] = parts(today)
  if (y !== undefined) {
    if (y < 100) y += 2000
    return isValidDate(y, m, d) ? ymd(y, m, d) : null
  }
  if (!isValidDate(ty, m, d) && !isValidDate(ty + 1, m, d)) return null
  const thisYear = isValidDate(ty, m, d) ? ymd(ty, m, d) : null
  if (thisYear && thisYear >= today) return thisYear
  return isValidDate(ty + 1, m, d) ? ymd(ty + 1, m, d) : null
}

const DATE_PATTERNS: [RegExp, (m: RegExpMatchArray, today: string) => string | null][] = [
  [/^(?:today|tod|tdy)$/, (_, t) => t],
  [/^(?:tomorrow|tmr|tmrw|tom)$/, (_, t) => addDays(t, 1)],
  [/^yesterday$/, (_, t) => addDays(t, -1)],
  [/^(?:this\s+)?weekend$/, (_, t) => (weekday(t) === 0 ? t : nextWeekday(t, 6, false))],
  [/^next\s+weekend$/, (_, t) => addDays(nextWeekday(t, 6, true), weekday(t) === 6 || weekday(t) === 0 ? 0 : 7)],
  [/^next\s+week$/, (_, t) => nextWeekday(t, 1, true)],
  [/^next\s+month$/, (_, t) => addMonths(t, 1, 1)],
  [/^next\s+year$/, (_, t) => `${parts(t)[0] + 1}-01-01`],
  [new RegExp(`^(?:this\\s+)?(${WD_RE})$`), (m, t) => nextWeekday(t, WEEKDAYS[m[1]], false)],
  [new RegExp(`^next\\s+(${WD_RE})$`), (m, t) => nextWeekday(t, WEEKDAYS[m[1]], true)],
  [
    new RegExp(`^in\\s+(${NUM_RE})\\s+(${UNIT_RE})$`),
    (m, t) => {
      const n = num(m[1])
      const u = unitOf(m[2])
      return u === 'day' ? addDays(t, n) : u === 'week' ? addDays(t, 7 * n) : addMonths(t, u === 'month' ? n : 12 * n)
    },
  ],
  [/^(\d{4})-(\d{1,2})-(\d{1,2})$/, (m) => (isValidDate(+m[1], +m[2], +m[3]) ? ymd(+m[1], +m[2], +m[3]) : null)],
  [/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/, (m, t) => upcoming(t, +m[1], +m[2], m[3] ? +m[3] : undefined)],
  [
    new RegExp(`^(${MONTH_RE})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?$`),
    (m, t) => upcoming(t, MONTHS[m[1]], +m[2], m[3] ? +m[3] : undefined),
  ],
  [
    new RegExp(`^(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MONTH_RE})(?:,?\\s+(\\d{4}))?$`),
    (m, t) => upcoming(t, MONTHS[m[2]], +m[1], m[3] ? +m[3] : undefined),
  ],
  [
    new RegExp(`^(?:the\\s+)?${ORD}$`),
    (m, t) => {
      const d = +m[1]
      if (d < 1 || d > 31) return null
      const [y, mo, td] = parts(t)
      if (d >= td && d <= daysInMonth(y, mo)) return ymd(y, mo, d)
      return addMonths(ymd(y, mo, 1), 1, d)
    },
  ],
]

function parseDate(s: string, today: string): string | null {
  for (const [re, f] of DATE_PATTERNS) {
    const m = s.match(re)
    if (m) return f(m, today)
  }
  return null
}

// ---------- repeating schedules ----------

function parseWeekdayList(s: string): number[] | null {
  const items = s.split(/\s*(?:,|\band\b|&)\s*/).filter(Boolean)
  if (!items.length) return null
  const out: number[] = []
  for (const it of items) {
    if (!(it in WEEKDAYS)) return null
    out.push(WEEKDAYS[it])
  }
  return [...new Set(out)].sort()
}

/** Parses the schedule part after "every" (or a word like "daily"). */
function parseSchedule(s: string, today: string): Recurrence | null {
  const word: Record<string, Recurrence> = {
    daily: { freq: 'day', interval: 1 },
    weekly: { freq: 'week', interval: 1 },
    biweekly: { freq: 'week', interval: 2 },
    fortnightly: { freq: 'week', interval: 2 },
    monthly: { freq: 'month', interval: 1 },
    yearly: { freq: 'year', interval: 1 },
    annually: { freq: 'year', interval: 1 },
  }
  if (s in word) return { ...word[s] }
  let m = s.match(/^(every!?|ev!?)\s+(.+)$/)
  if (!m) return null
  const fromCompletion = m[1].endsWith('!')
  let rest = m[2]
  let interval = 1
  const other = rest.match(/^other\s+(.+)$/)
  if (other) {
    interval = 2
    rest = other[1]
  }
  const done = (r: Recurrence): Recurrence => (fromCompletion ? { ...r, fromCompletion } : r)

  if (rest === 'day') return done({ freq: 'day', interval })
  if (rest === 'weekday' || rest === 'workday' || rest === 'work day') return done({ freq: 'week', interval: 1, weekdays: [1, 2, 3, 4, 5] })
  if (rest === 'weekend') return done({ freq: 'week', interval, weekdays: [0, 6] })
  if (rest === 'week') return done({ freq: 'week', interval })
  if (rest === 'month') return done({ freq: 'month', interval })
  if (rest === 'year') return done({ freq: 'year', interval })
  m = rest.match(new RegExp(`^(${NUM_RE})\\s+(${UNIT_RE})$`))
  if (m && !other) {
    const n = num(m[1])
    if (n < 1) return null
    return done({ freq: unitOf(m[2]), interval: n })
  }
  const wds = parseWeekdayList(rest)
  if (wds) return done({ freq: 'week', interval, weekdays: wds })
  m = rest.match(/^last\s+day(?:\s+of(?:\s+the)?\s+month)?$/)
  if (m) return done({ freq: 'month', interval, monthDay: -1 })
  m = rest.match(new RegExp(`^(?:the\\s+)?${ORD}(?:\\s+of(?:\\s+the)?\\s+month)?$`))
  if (m && +m[1] >= 1 && +m[1] <= 31) return done({ freq: 'month', interval, monthDay: +m[1] })
  m = rest.match(new RegExp(`^(${MONTH_RE})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?$`)) ?? null
  if (m && isValidDate(2028, MONTHS[m[1]], +m[2])) return done({ freq: 'year', interval, month: MONTHS[m[1]], monthDay: +m[2] })
  m = rest.match(new RegExp(`^(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MONTH_RE})$`))
  if (m && isValidDate(2028, MONTHS[m[2]], +m[1])) return done({ freq: 'year', interval, month: MONTHS[m[2]], monthDay: +m[1] })
  void today
  return null
}

/** The first date after `base` that fits the schedule. `step` = 1 finds the very next match. */
function stepAfter(r: Recurrence, base: string, step = r.interval): string {
  switch (r.freq) {
    case 'day':
      return addDays(base, step)
    case 'week': {
      if (!r.weekdays?.length) return addDays(base, 7 * step)
      // Rest of this (Monday-start) week first, then `step` weeks on.
      const mondayOffset = (weekday(base) + 6) % 7
      const weekStart = addDays(base, -mondayOffset)
      for (let i = mondayOffset + 1; i < 7; i++) {
        const d = addDays(weekStart, i)
        if (r.weekdays.includes(weekday(d))) return d
      }
      const nextWeek = addDays(weekStart, 7 * step)
      for (let i = 0; i < 7; i++) {
        const d = addDays(nextWeek, i)
        if (r.weekdays.includes(weekday(d))) return d
      }
      return addDays(base, 7 * step)
    }
    case 'month': {
      if (r.monthDay !== undefined) {
        const [y, m, d] = parts(base)
        const target = r.monthDay === -1 ? daysInMonth(y, m) : Math.min(r.monthDay, daysInMonth(y, m))
        if (step === 1 && target > d) return ymd(y, m, target)
        return addMonths(ymd(y, m, 1), step, r.monthDay)
      }
      return addMonths(base, step)
    }
    case 'year': {
      const [y, m, d] = parts(base)
      if (r.month && r.monthDay) {
        const thisYear = isValidDate(y, r.month, r.monthDay) ? ymd(y, r.month, r.monthDay) : null
        if (step === 1 && thisYear && thisYear > base) return thisYear
        for (let k = step; k < step + 8; k++) if (isValidDate(y + k, r.month, r.monthDay)) return ymd(y + k, r.month, r.monthDay)
      }
      return addMonths(ymd(y, m, 1), 12 * step, d)
    }
  }
}

/** First date on or after today that fits the schedule. */
export function firstOccurrence(r: Recurrence, today: string): string {
  const anchored = !!(r.weekdays?.length || r.monthDay !== undefined || r.month)
  return anchored ? stepAfter(r, addDays(today, -1), 1) : today
}

/** Where a repeating task moves when completed. Never lands in the past. */
export function nextDue(r: Recurrence, dueDate: string | null | undefined, today: string): string {
  if (r.fromCompletion || !dueDate) return stepAfter(r, today)
  let next = stepAfter(r, dueDate)
  for (let i = 0; next < today && i < 1000; i++) next = stepAfter(r, next)
  return next
}

// ---------- the full phrase ----------

const clean = (s: string) =>
  s
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()

/** Parses a whole phrase like "tomorrow at 5pm", "every other fri", "dec 25". Null if it isn't one. */
export function parseDue(input: string, today: string): Due | null {
  let s = clean(input).replace(/^(?:on|due|by|due on|due by)\s+/, '')
  if (!s) return null
  const string = input.trim().replace(/\s+/g, ' ').replace(/^(?:on|due|by|due on|due by)\s+/i, '')

  // Optional time at the end ("… at 5pm") or start ("5pm …").
  let time: string | undefined
  const tail = s.match(/^(.*?)\s+((?:at\s+|@\s*)?(?:\d{1,2}(?::\d{2})?\s*(?:am|pm|a|p)|\d{1,2}:\d{2}|noon|midnight)|at\s+\d{1,2}|(?:in the\s+)?(?:morning|afternoon|evening))$/)
  const head = s.match(/^((?:at\s+)?(?:\d{1,2}(?::\d{2})?\s*(?:am|pm)|\d{1,2}:\d{2}|noon))\s+(.+)$/)
  const whole = parseTime(s)
  if (whole) {
    return { date: today, time: whole, string }
  }
  if (tail) {
    const t = parseTime(tail[2])
    if (t) {
      time = t
      s = tail[1]
    }
  } else if (head) {
    const t = parseTime(head[1])
    if (t) {
      time = t
      s = head[2]
    }
  }

  const rec = parseSchedule(s, today)
  if (rec) return { date: firstOccurrence(rec, today), time, recurrence: rec, string }
  const date = parseDate(s, today)
  if (date) return { date, time, string }
  return null
}

/** Short words that are usually ordinary words in a task name, so free text never reads them as dates alone. */
const AMBIGUOUS = new Set([
  'sun', 'sat', 'mon', 'tue', 'tues', 'wed', 'weds', 'thu', 'thur', 'thurs', 'fri', 'tom', 'tod', 'tdy',
  'jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'sept', 'oct', 'nov', 'dec',
  'morning', 'afternoon', 'evening', 'noon', 'midnight', 'weekend',
])

export interface FoundDue {
  due: Due
  start: number
  end: number
}

/**
 * Finds the longest date phrase inside free text ("Pay rent every month on the 1st" is fine,
 * "Fix the sun shade" is not a date). `skip(token)` marks tokens that belong to other syntax.
 */
export function findDue(text: string, today: string, skip: (token: string) => boolean = () => false): FoundDue | null {
  const tokens: { s: string; start: number; end: number }[] = []
  for (const m of text.matchAll(/\S+/g)) tokens.push({ s: m[0], start: m.index!, end: m.index! + m[0].length })
  let best: FoundDue | null = null
  for (let i = 0; i < tokens.length; i++) {
    if (skip(tokens[i].s)) continue
    for (let j = i; j < tokens.length && j < i + 8; j++) {
      if (skip(tokens[j].s)) break
      const start = tokens[i].start
      const end = tokens[j].end
      const phrase = text.slice(start, end).replace(/[.,;?]+$/, '')
      if (i === j && AMBIGUOUS.has(phrase.toLowerCase())) continue
      if (/^(?:on|due|by)$/i.test(tokens[i].s) && i === j) continue
      const due = parseDue(phrase, today)
      if (!due) continue
      const len = phrase.length
      if (!best || len > best.end - best.start) best = { due, start, end: start + len }
    }
  }
  return best
}

// ---------- display ----------

export function formatTime(t: string): string {
  const [h, m] = t.split(':').map(Number)
  const ap = h >= 12 ? 'PM' : 'AM'
  const h12 = h % 12 === 0 ? 12 : h % 12
  return m ? `${h12}:${pad(m)} ${ap}` : `${h12} ${ap}`
}

export type DueTone = 'overdue' | 'today' | 'tomorrow' | 'week' | 'later'

export function formatDate(date: string, today: string): string {
  const diff = daysBetween(today, date)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Tomorrow'
  if (diff === -1) return 'Yesterday'
  if (diff > 1 && diff < 7) return WEEKDAY_NAMES[weekday(date)]
  const [y, m, d] = parts(date)
  const base = `${MONTH_NAMES[m - 1]} ${d}`
  return y === parts(today)[0] ? base : `${base} ${y}`
}

export function formatDue(date: string, time: string | null | undefined, today: string): { label: string; tone: DueTone } {
  const diff = daysBetween(today, date)
  const label = formatDate(date, today) + (time ? ` ${formatTime(time)}` : '')
  const tone: DueTone = diff < 0 ? 'overdue' : diff === 0 ? 'today' : diff === 1 ? 'tomorrow' : diff < 7 ? 'week' : 'later'
  return { label, tone }
}

/** "Wed Dec 9" style heading for day lists. */
export function dayHeading(date: string, today: string): string {
  const [, m, d] = parts(date)
  const rel = daysBetween(today, date)
  const name = WEEKDAY_NAMES[weekday(date)]
  const base = `${MONTH_NAMES[m - 1]} ${d} · ${name}`
  return rel === 0 ? `${base} · Today` : rel === 1 ? `${base} · Tomorrow` : base
}

/** Tidy description of a schedule, used when nothing typed is available. */
export function describeRecurrence(r: Recurrence): string {
  const every = r.fromCompletion ? 'every!' : 'every'
  const n = r.interval
  switch (r.freq) {
    case 'day':
      return n === 1 ? `${every} day` : `${every} ${n} days`
    case 'week':
      if (r.weekdays?.length) {
        if (r.weekdays.join() === '1,2,3,4,5') return `${every} weekday`
        const names = r.weekdays.map((w) => WEEKDAY_NAMES[w].slice(0, 3)).join(', ')
        return n === 2 ? `${every} other ${names}` : `${every} ${names}`
      }
      return n === 1 ? `${every} week` : `${every} ${n} weeks`
    case 'month':
      if (r.monthDay === -1) return `${every} last day`
      if (r.monthDay) return `${every} ${ordinal(r.monthDay)}`
      return n === 1 ? `${every} month` : `${every} ${n} months`
    case 'year':
      if (r.month && r.monthDay) return `${every} ${MONTH_NAMES[r.month - 1]} ${r.monthDay}`
      return n === 1 ? `${every} year` : `${every} ${n} years`
  }
}

export function ordinal(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'
  return `${n}${s}`
}
