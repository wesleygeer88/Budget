/**
 * Natural-language due dates and repeating schedules, all on local calendar dates
 * written as "YYYY-MM-DD" (times as 24-hour "HH:MM").
 *
 * parseDue("every mon at 9am", today) -> { date, time, recurrence, string }
 * findDue("Call mom tomorrow 5pm", today) -> the due date plus where it sits in the text
 * nextDue(task due, today) -> where a repeating task goes when it's completed, or null when it has ended
 */

export interface Recurrence {
  freq: 'day' | 'week' | 'month' | 'year'
  interval: number
  /** 0 = Sunday … 6 = Saturday. Weekly: the days it falls on. With `nth`: the weekday that's counted ("2nd Sat"). */
  weekdays?: number[]
  /** Day of the month; -1 = last day. */
  monthDay?: number
  /** Several days of the month ("every 1st and 15th"). */
  monthDays?: number[]
  /** Which one in the month, of a weekday or a workday; -1 = last. */
  nth?: number
  /** Count Monday to Friday only ("every 3 workdays", "every last workday"). */
  workday?: boolean
  /** 1-12, for yearly schedules, with monthDay or nth. */
  month?: number
  /** Several days of the year, as [month, day]. */
  dates?: [number, number][]
  /** The last day it can fall on. */
  until?: string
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
const NTH_WORDS: Record<string, number> = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, last: -1 }
const NTH_RE = `(?:${Object.keys(NTH_WORDS).join('|')}|\\d{1,2}(?:st|nd|rd|th))`
const nthOf = (s: string) => NTH_WORDS[s] ?? parseInt(s)
const UNIT_RE = `days?|weeks?|wks?|months?|mos?|quarters?|years?|yrs?`
const unitOf = (u: string): Recurrence['freq'] =>
  u.startsWith('d') ? 'day' : u.startsWith('w') ? 'week' : u.startsWith('m') ? 'month' : 'year'

export const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

// ---------- times ----------

const TIME_PATTERNS: [RegExp, (m: RegExpMatchArray) => string | null][] = [
  [/^(?:at\s+|@\s*)?(\d{1,2})(?::(\d{2}))?(\s*[ap]\.?m\.?|[ap])$/, (m) => to24(+m[1], +(m[2] ?? 0), m[3].trim())],
  [/^(?:at\s+|@\s*)?(\d{1,2}):(\d{2})$/, (m) => to24(+m[1], +m[2])],
  [/^(?:at\s+)(\d{1,2})$/, (m) => to24(+m[1], 0, +m[1] >= 1 && +m[1] <= 6 ? 'pm' : undefined)],
  [/^(?:at\s+)?noon$/, () => '12:00'],
  [/^(?:at\s+)?midnight$/, () => '00:00'],
  [/^(?:in the\s+)?morning$/, () => '09:00'],
  [/^(?:in the\s+)?afternoon$/, () => '14:00'],
  [/^(?:in the\s+)?evening$/, () => '18:00'],
  [/^(?:at\s+)?night$/, () => '20:00'],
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
  [/^(?:the\s+)?(?:end of (?:the\s+)?month|last day of (?:the\s+)?month|eom)$/, (_, t) => addMonths(t, 0, -1)],
  [/^(?:the\s+)?end of (?:the\s+)?year$/, (_, t) => `${parts(t)[0]}-12-31`],
  [new RegExp(`^mid\\s+(${MONTH_RE})$`), (m, t) => upcoming(t, MONTHS[m[1]], 15)],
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

const list = (s: string) => s.split(/\s*(?:,\s*and\b|,|\band\b|&)\s*/).filter(Boolean)

function parseWeekdayList(s: string): number[] | null {
  const out = list(s).map((it) => WEEKDAYS[it])
  return out.length && out.every((w) => w !== undefined) ? [...new Set(out)].sort() : null
}

/** "15th", "the 1st and 15th", "2, 15, 27", "last day". */
function parseMonthDays(s: string): number[] | null {
  const items = list(s.replace(/\s+of(?:\s+(?:the|each|every))?\s+month$/, ''))
  const out: number[] = []
  for (const it of items) {
    const m = it.match(/^(?:the\s+)?(?:(\d{1,2})(st|nd|rd|th)?|(last)(?:\s+day)?)$/)
    // A lone bare number ("every 5") says nothing about days.
    if (!m || (items.length === 1 && m[1] && !m[2]) || (items.length === 1 && it === 'last')) return null
    const d = m[3] ? -1 : +m[1]
    if (d !== -1 && (d < 1 || d > 31)) return null
    out.push(d)
  }
  return out.length ? [...new Set(out)].sort((a, b) => (a === -1 ? 32 : a) - (b === -1 ? 32 : b)) : null
}

/** "jan 14, apr 14 and jun 15" or "14 jan, 14 apr". */
function parseYearDays(s: string): [number, number][] | null {
  const out: [number, number][] = []
  for (const it of list(s)) {
    const a = it.match(new RegExp(`^(${MONTH_RE})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?$`))
    const b = it.match(new RegExp(`^(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MONTH_RE})$`))
    const m = a ? MONTHS[a[1]] : b ? MONTHS[b[2]] : 0
    const d = a ? +a[2] : b ? +b[1] : 0
    if (!m || !isValidDate(2028, m, d)) return null
    out.push([m, d])
  }
  return out.length ? out.sort((x, y) => x[0] - y[0] || x[1] - y[1]) : null
}

const monthly = (days: number[]): Partial<Recurrence> => (days.length > 1 ? { monthDays: days } : { monthDay: days[0] })

/** Parses the schedule part after "every" (or a word like "daily"). */
function parseSchedule(s: string): Recurrence | null {
  const word: Record<string, Recurrence> = {
    daily: { freq: 'day', interval: 1 },
    weekly: { freq: 'week', interval: 1 },
    biweekly: { freq: 'week', interval: 2 },
    fortnightly: { freq: 'week', interval: 2 },
    monthly: { freq: 'month', interval: 1 },
    quarterly: { freq: 'month', interval: 3 },
    yearly: { freq: 'year', interval: 1 },
    annually: { freq: 'year', interval: 1 },
  }
  if (s in word) return { ...word[s] }
  let m = s.match(/^(every!?|ev!?|after)\s+(.+)$/)
  if (!m) return null
  const fromCompletion = m[1].endsWith('!') || m[1] === 'after'
  let rest = m[2].replace(/^the\s+/, '')
  // "after 10 days" is every! 10 days; nothing else can come after "after".
  if (m[1] === 'after' && !new RegExp(`^(?:${NUM_RE})\\s+(?:${UNIT_RE})$`).test(rest)) return null
  const done = (r: Recurrence): Recurrence => (fromCompletion ? { ...r, fromCompletion } : r)

  // How often: "other", "3 weeks", "2 months" … what's left is which days.
  let interval = 1
  const other = rest.match(/^other\s+(.+)$/)
  if (other) {
    interval = 2
    rest = other[1]
  }
  if (/^(?:weekday|workday|work day)$/.test(rest) && !other) return done({ freq: 'week', interval: 1, weekdays: [1, 2, 3, 4, 5] })
  m = rest.match(new RegExp(`^(?:(${NUM_RE})\\s+)?(?:weekdays?|workdays?|work days?)$`))
  if (m) return done({ freq: 'day', interval: m[1] ? num(m[1]) : interval, workday: true })
  if (rest === 'weekend') return done({ freq: 'week', interval, weekdays: [0, 6] })
  // "every 3rd day" is every 3 days.
  m = rest.match(new RegExp(`^(${NTH_RE})\\s+(day|week|month|year)$`))
  if (m && !m[1].startsWith('last') && nthOf(m[1]) > 0) return done({ freq: unitOf(m[2]), interval: nthOf(m[1]) })

  m = rest.match(new RegExp(`^(?:(${NUM_RE})\\s+)?(${UNIT_RE})(?:\\s+on(?:\\s+the)?\\s+(.+))?$`))
  if (m && !(m[1] && other)) {
    const n = m[1] ? num(m[1]) : interval
    if (n < 1) return null
    const quarters = m[2].startsWith('q')
    const r: Recurrence = { freq: quarters ? 'month' : unitOf(m[2]), interval: quarters ? 3 * n : n }
    if (!m[3]) return done(r)
    if (r.freq === 'week') {
      const weekdays = parseWeekdayList(m[3])
      return weekdays && done({ ...r, weekdays })
    }
    if (r.freq === 'month') {
      const days = parseMonthDays(m[3])
      if (days) return done({ ...r, ...monthly(days) })
      const which = parseNth(m[3])
      return which && !which.month ? done({ ...r, ...which }) : null
    }
    if (r.freq === 'year') {
      const dates = parseYearDays(m[3])
      return dates && done({ ...r, ...yearly(dates) })
    }
    return null
  }

  const weekdays = parseWeekdayList(rest)
  if (weekdays) return done({ freq: 'week', interval, weekdays })
  const days = parseMonthDays(rest)
  if (days) return done({ freq: 'month', interval, ...monthly(days) })
  const dates = parseYearDays(rest)
  if (dates) return done({ freq: 'year', interval, ...yearly(dates) })
  const which = parseNth(rest)
  if (which) return done({ freq: which.month ? 'year' : 'month', interval, ...which })
  return null
}

const yearly = (dates: [number, number][]): Partial<Recurrence> => (dates.length > 1 ? { dates } : { month: dates[0][0], monthDay: dates[0][1] })

/** "2nd sat", "last friday of the month", "first workday", "4th thu of november". */
function parseNth(s: string): (Partial<Recurrence> & { nth: number }) | null {
  const m = s.match(new RegExp(`^(${NTH_RE})\\s+(${WD_RE}|weekday|workday|work day)(?:\\s+(?:(?:of|in)\\s+)?(?:(?:the|each|every)\\s+month|(${MONTH_RE})))?$`))
  if (!m) return null
  const nth = nthOf(m[1])
  const workday = !(m[2] in WEEKDAYS)
  if (nth === 0 || nth > (workday ? 23 : 5)) return null
  return { nth, ...(workday ? { workday: true } : { weekdays: [WEEKDAYS[m[2]]] }), ...(m[3] ? { month: MONTHS[m[3]] } : {}) }
}

const isWorkday = (d: string) => weekday(d) >= 1 && weekday(d) <= 5

/** The days a monthly schedule falls on in one month, in order. Empty when it has none ("5th Sat"). */
function daysInOneMonth(r: Recurrence, y: number, m: number): string[] {
  const dim = daysInMonth(y, m)
  if (r.nth !== undefined) {
    const fits = Array.from({ length: dim }, (_, i) => ymd(y, m, i + 1)).filter((d) => (r.workday ? isWorkday(d) : weekday(d) === r.weekdays![0]))
    const d = r.nth === -1 ? fits.at(-1) : fits[r.nth - 1]
    return d ? [d] : []
  }
  const days = r.monthDays ?? [r.monthDay!]
  return [...new Set(days.map((d) => ymd(y, m, d === -1 ? dim : Math.min(d, dim))))].sort()
}

function daysInOneYear(r: Recurrence, y: number): string[] {
  if (r.nth !== undefined) return daysInOneMonth(r, y, r.month!)
  return (r.dates ?? [[r.month!, r.monthDay!] as [number, number]]).filter(([m, d]) => isValidDate(y, m, d)).map(([m, d]) => ymd(y, m, d))
}

const hasMonthDays = (r: Recurrence) => r.monthDay !== undefined || !!r.monthDays || r.nth !== undefined

/** The first date after `base` that fits the schedule. `step` = 1 finds the very next match. */
function stepAfter(r: Recurrence, base: string, step = r.interval): string {
  const [y, m, d] = parts(base)
  switch (r.freq) {
    case 'day': {
      if (!r.workday) return addDays(base, step)
      let at = base
      for (let left = step; left > 0; ) {
        at = addDays(at, 1)
        if (isWorkday(at)) left--
      }
      return at
    }
    case 'week': {
      if (!r.weekdays?.length) return addDays(base, 7 * step)
      // Rest of this (Monday-start) week first, then `step` weeks on.
      const mondayOffset = (weekday(base) + 6) % 7
      const weekStart = addDays(base, -mondayOffset)
      for (let i = mondayOffset + 1; i < 7; i++) {
        const at = addDays(weekStart, i)
        if (r.weekdays.includes(weekday(at))) return at
      }
      const nextWeek = addDays(weekStart, 7 * step)
      for (let i = 0; i < 7; i++) {
        const at = addDays(nextWeek, i)
        if (r.weekdays.includes(weekday(at))) return at
      }
      return addDays(base, 7 * step)
    }
    case 'month': {
      if (!hasMonthDays(r)) return addMonths(base, step)
      // Rest of this month first (when it can fall on several days), then `step` months on.
      const here = daysInOneMonth(r, y, m)
      const later = here.find((x) => x > base)
      if (later && (step === 1 || here.length > 1)) return later
      for (let k = step; k <= step * 60; k += step) {
        const [ny, nm] = parts(addMonths(ymd(y, m, 1), k))
        const first = daysInOneMonth(r, ny, nm)[0]
        if (first) return first
      }
      return addMonths(base, step)
    }
    case 'year': {
      if (!r.month && !r.dates) return addMonths(ymd(y, m, 1), 12 * step, d)
      const here = daysInOneYear(r, y)
      const later = here.find((x) => x > base)
      if (later && (step === 1 || here.length > 1)) return later
      for (let k = step; k < step + 8; k++) {
        const first = daysInOneYear(r, y + k)[0]
        if (first) return first
      }
      return addMonths(ymd(y, m, 1), 12 * step, d)
    }
  }
}

/** First date on or after `from` that fits the schedule. */
export function firstOccurrence(r: Recurrence, from: string): string {
  const anchored = !!(r.weekdays?.length || hasMonthDays(r) || r.month || r.dates || r.workday)
  return anchored ? stepAfter(r, addDays(from, -1), 1) : from
}

/**
 * Where a repeating task moves when it's completed; null when that was the last time. A late one goes to the next date
 * after today, so finishing Tuesday's daily task on Thursday puts it on Friday.
 */
export function nextDue(r: Recurrence, dueDate: string | null | undefined, today: string): string | null {
  let next = stepAfter(r, r.fromCompletion || !dueDate ? today : dueDate)
  for (let i = 0; next <= today && i < 5000; i++) next = stepAfter(r, next)
  return r.until && next > r.until ? null : next
}

// ---------- the full phrase ----------

const clean = (s: string) =>
  s
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()

const TIME_TAIL = /^(.*?)\s+((?:at\s+|@\s*)?(?:\d{1,2}(?::\d{2})?(?:\s*[ap]\.?m\.?|[ap])|\d{1,2}:\d{2}|noon|midnight|night)|at\s+\d{1,2}|(?:in the\s+)?(?:morning|afternoon|evening))$/
const TIME_HEAD = /^((?:at\s+)?(?:\d{1,2}(?::\d{2})?\s*(?:am|pm)|\d{1,2}:\d{2}|noon))\s+(.+)$/
const REPEATS = /^(?:every|ev|daily|weekly|biweekly|fortnightly|monthly|quarterly|yearly|annually|after)\b/

/** Parses a whole phrase like "tomorrow at 5pm", "every other fri", "dec 25". Null if it isn't one. */
export function parseDue(input: string, today: string, now = new Date()): Due | null {
  let s = clean(input).replace(/^(?:on|due|by|due on|due by)\s+/, '')
  if (!s) return null
  const string = input.trim().replace(/\s+/g, ' ').replace(/^(?:on|due|by|due on|due by)\s+/i, '')

  // "in 2 hours", "in 30 min"
  const soon = s.match(new RegExp(`^in\\s+(${NUM_RE}|half an)\\s+(minutes?|mins?|hours?|hrs?)$`))
  if (soon) {
    const n = soon[1] === 'half an' ? 0.5 : num(soon[1])
    const at = new Date(now.getTime() + n * (soon[2].startsWith('m') ? 60_000 : 3_600_000))
    return { date: todayLocal(at), time: `${pad(at.getHours())}:${pad(at.getMinutes())}`, string }
  }
  s = s.replace(/^tonight$/, 'today at night').replace(/^(every!?|ev!?)\s+(morning|afternoon|evening|night)$/, '$1 day $2')

  // "… starting jan 5", "… until march 1", "… for 6 weeks"
  let start: string | undefined
  let until: string | undefined
  let count: string[] | null = null
  if (REPEATS.test(s))
    for (;;) {
      const m = s.match(/^(.+)\s+(starting|beginning|from|until|till|til|ending|through|thru)\s+(?:on\s+)?(.+?)$/)
      const f = s.match(new RegExp(`^(.+)\\s+for\\s+(${NUM_RE})\\s+(${UNIT_RE})$`))
      if (f && !count) {
        count = [f[2], f[3]]
        s = f[1]
        continue
      }
      if (!m) break
      const when = parseDate(m[3], today)
      if (!when) return null
      if (/^(?:start|begin|from)/.test(m[2])) start = when
      else until = when
      s = m[1]
    }

  // Optional time at the end ("… at 5pm") or start ("5pm …").
  let time: string | undefined
  const whole = parseTime(s)
  if (whole) return { date: today, time: whole, string }
  const tail = s.match(TIME_TAIL)
  const head = s.match(TIME_HEAD)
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

  const rec = parseSchedule(s)
  if (rec) {
    const from = start && start > today ? start : today
    const date = firstOccurrence(rec, from)
    if (count) {
      const n = num(count[0])
      const u = unitOf(count[1])
      until = addDays(u === 'day' ? addDays(from, n) : u === 'week' ? addDays(from, 7 * n) : addMonths(from, count[1].startsWith('q') ? 3 * n : u === 'month' ? n : 12 * n), -1)
    }
    if (until) {
      if (until < date) return null
      rec.until = until
    }
    // "every month" from the 31st stays at the end of the month instead of slipping to the 28th for good.
    if (rec.freq === 'month' && !hasMonthDays(rec) && +date.slice(8) > 28) rec.monthDay = +date.slice(8)
    return { date, time, recurrence: rec, string }
  }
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

/**
 * "chapter 3/4 of the book", "1/2 gallon of milk" and "the 2nd floor" aren't dates; "Pay rent 1/15", "1/15 dentist" and
 * "Pay rent the 1st" are.
 */
function looksLikeDate(phrase: string, first: boolean, last: boolean): boolean {
  if (/^\d{1,2}\/\d{1,2}$/.test(phrase)) return last || (first && !/^(?:[1-7]\/8|[1-3]\/4|[12]\/3|1\/2|\d\/16)$/.test(phrase))
  if (/^(?:the )?\d{1,2}(?:st|nd|rd|th)$/.test(phrase)) return last
  return true
}

export interface FoundDue {
  due: Due
  start: number
  end: number
}

/**
 * Finds the longest date phrase inside free text ("Pay rent every month on the 1st" is fine,
 * "Fix the sun shade" is not a date). `skip(token)` marks tokens that belong to other syntax, `counts` which part of the
 * text a date can be in.
 */
export function findDue(text: string, today: string, skip: (token: string) => boolean = () => false, counts: (start: number, end: number) => boolean = () => true): FoundDue | null {
  const tokens: { s: string; start: number; end: number }[] = []
  for (const m of text.matchAll(/\S+/g)) tokens.push({ s: m[0], start: m.index!, end: m.index! + m[0].length })
  let best: FoundDue | null = null
  const first = (i: number) => tokens.slice(0, i).every((t) => skip(t.s))
  const last = (j: number) => tokens.slice(j + 1).every((t) => skip(t.s))
  for (let i = 0; i < tokens.length; i++) {
    if (skip(tokens[i].s)) continue
    for (let j = i; j < tokens.length && j < i + 13; j++) {
      if (skip(tokens[j].s)) break
      const start = tokens[i].start
      const end = tokens[j].end
      const phrase = text.slice(start, end).replace(/[.,;?]+$/, '')
      if (!counts(start, start + phrase.length)) continue
      if (i === j && AMBIGUOUS.has(phrase.toLowerCase())) continue
      if (!looksLikeDate(phrase.toLowerCase(), first(i), last(j))) continue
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

/** A schedule in words that parseDue understands again: "every other month on the 15th". */
export function describeRecurrence(r: Recurrence): string {
  const every = r.fromCompletion ? 'every!' : 'every'
  const n = r.interval
  const day = (w: number) => WEEKDAY_NAMES[w].slice(0, 3)
  const nth = r.nth === undefined ? '' : r.nth === -1 ? 'last' : r.workday && r.nth === 1 ? 'first' : ordinal(r.nth)
  const which = nth && `${nth} ${r.workday ? 'workday' : day(r.weekdays![0])}`
  const days = (r.monthDays ?? (r.monthDay === undefined ? [] : [r.monthDay])).map((d) => (d === -1 ? 'last day' : ordinal(d)))
  /** "every day", "every 2 days" */
  const often = (unit: string) => (n === 1 ? `${every} ${unit}` : `${every} ${n} ${unit}s`)
  /** "every other month on …", "every 3 months on …" */
  const oftenOn = (unit: string) => (n === 2 ? `${every} other ${unit}` : often(unit))
  const text = () => {
    switch (r.freq) {
      case 'day':
        return often(r.workday ? 'workday' : 'day')
      case 'week': {
        if (!r.weekdays?.length) return often('week')
        if (r.weekdays.join() === '1,2,3,4,5') return `${every} weekday`
        const names = r.weekdays.map(day).join(', ')
        return n === 1 ? `${every} ${names}` : n === 2 ? `${every} other ${names}` : `${every} ${n} weeks on ${names}`
      }
      case 'month': {
        const on = which || and(days)
        if (!on) return often('month')
        return n === 1 ? `${every} ${on}` : `${oftenOn('month')} on the ${on}`
      }
      case 'year': {
        const dates = r.dates ?? (r.month && r.monthDay ? [[r.month, r.monthDay] as [number, number]] : [])
        const on = which ? `${which} of ${MONTH_NAMES[r.month! - 1]}` : dates.map(([m, d]) => `${MONTH_NAMES[m - 1]} ${d}`).join(', ')
        if (!on) return often('year')
        return n === 1 ? `${every} ${on}` : which ? `${every} other ${on}` : `${oftenOn('year')} on ${on}`
      }
    }
  }
  return text() + (r.until ? ` until ${longDate(r.until)}` : '')
}

const and = (words: string[]) => (words.length < 2 ? (words[0] ?? '') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`)

/** "Mar 1 2027" */
const longDate = (d: string) => `${MONTH_NAMES[parts(d)[1] - 1]} ${parts(d)[2]} ${parts(d)[0]}`

export function ordinal(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'
  return `${n}${s}`
}
