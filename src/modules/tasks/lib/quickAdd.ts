import { findDue, parseDue, type FoundDue } from './dates'
import { parseReminder } from './reminders'

/**
 * Quick add: one line holds the whole task.
 *   "Pay water bill tomorrow 5pm #Home /Bills @errand p1 +Allie"
 * #project  /section  @label  p1-p4 priority  +person  {apr 15} deadline  !30m reminder  and a date phrase anywhere.
 */
export interface QuickParse {
  content: string
  project?: string
  section?: string
  labels: string[]
  priority?: 1 | 2 | 3 | 4
  assignee?: string
  due?: FoundDue
  deadline?: string
  /** What came after each "!"; parseReminder reads it, for the date the task ends up with. */
  reminders: string[]
  /** "#2" and "+1" when there's no such project or person: they stay in the name. */
  unknown: string[]
  /** The words that say where it goes, as typed: "#Home", "/Bills". */
  place: string[]
}

export interface Reading {
  noDate?: boolean
  /** The name as it was, when a task is being changed: words that were there before stay words. */
  was?: string
  /** Is there a project ("#") or person ("+") like this? */
  knows?: (sign: '#' | '+', name: string) => boolean
}

const SPECIAL = /^(?:#\S+|\/\S+|@\S+|\+\S+|p[1-4])$/i

export const normalizeName = (s: string) => s.toLowerCase().replace(/[\s_-]+/g, '')

/** Which part of the text is new, from the first to the last letter that changed. */
function changed(was: string, text: string): [number, number] {
  const most = Math.min(was.length, text.length)
  let a = 0
  while (a < most && text[a] === was[a]) a++
  let b = 0
  while (b < most - a && text[text.length - 1 - b] === was[was.length - 1 - b]) b++
  return [a, text.length - b]
}

export function parseQuickAdd(text: string, today: string, { noDate, was, knows = () => true }: Reading = {}): QuickParse {
  const out: QuickParse = { content: '', labels: [], reminders: [], unknown: [], place: [] }
  const [from, to] = was === undefined ? [0, text.length] : changed(was, text)
  const typedNow = (start: number) => start >= from && start < to
  // The deadline comes out first; spaces take its place, so everything else stays where it was typed.
  text = text.replace(/\{([^{}]+)\}/, (whole, inner: string, at: number) => {
    const d = typedNow(at) ? parseDue(inner, today) : null
    if (!d || d.recurrence || d.time) return whole
    out.deadline = d.date
    return ' '.repeat(whole.length)
  })
  // Then the reminders: "!30m", "!tomorrow 9am".
  for (const m of text.matchAll(/(?<=^|\s)!(?=\S)/g)) {
    if (!typedNow(m.index)) continue
    const words = [...text.slice(m.index + 1).matchAll(/\S+/g)].slice(0, 5)
    for (let n = words.length; n; n--) {
      const last = words[n - 1]
      const phrase = text.slice(m.index + 1, m.index + 1 + last.index + last[0].length)
      if (!parseReminder(phrase, null)) continue
      out.reminders.push(phrase)
      text = text.slice(0, m.index) + ' '.repeat(phrase.length + 1) + text.slice(m.index + 1 + phrase.length)
      break
    }
  }
  const due = noDate ? null : findDue(text, today, (t) => SPECIAL.test(t), (start, end) => start < to && end > from)
  if (due) out.due = due
  const kept: string[] = []
  let i = 0
  for (const m of text.matchAll(/\S+/g)) {
    const start = m.index!
    const tok = m[0]
    i++
    if (due && start >= due.start && start < due.end) continue
    // "Pay rent by" is left when the date after it is taken out.
    if (due && /^(?:on|due|by)$/i.test(tok) && start < due.start && !text.slice(start + tok.length, due.start).trim()) continue
    const name = typedNow(start) ? tok.slice(1) : ''
    const sign = tok[0]
    if (name && sign === '/' && i > 1) out.section = name
    else if (name && sign === '@') out.labels.push(name)
    else if (name && /^p[1-4]$/i.test(tok)) out.priority = Number(name) as 1 | 2 | 3 | 4
    else if (name && (sign === '#' || sign === '+') && knows(sign, name)) {
      if (sign === '#') out.project = name
      else out.assignee = name
    } else {
      if (name && (sign === '#' || sign === '+')) out.unknown.push(tok)
      kept.push(tok)
      continue
    }
    if (sign === '#' || sign === '/') out.place.push(tok)
  }
  out.content = kept.join(' ')
  return out
}

/** Best match for a typed name: exact (ignoring case and spaces), then prefix. */
export function matchByName<T extends { name: string }>(items: T[], typed: string | undefined): T | undefined {
  if (!typed) return undefined
  const n = normalizeName(typed)
  return items.find((x) => normalizeName(x.name) === n) ?? items.find((x) => normalizeName(x.name).startsWith(n))
}

/** How long a name can be; the server keeps no more. */
const NAME_MAX = 500

/** A whole email pasted as a name: its beginning becomes the name, and all of it goes in the description. */
export function shortName(text: string): { content: string; rest: string } {
  if (text.length <= NAME_MAX) return { content: text, rest: '' }
  return { content: `${text.slice(0, 120).replace(/\s+\S*$/, '')}…`, rest: text }
}

/** The lines of a pasted list, without blank lines and the bullets, numbers or check boxes in front. */
export function listLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:[-*•–◦▪]\s+|\d{1,3}[.)]\s+)?(?:\[[ xX]?\]\s+|[☐☑✓✔]\s*)?/, '').trim())
    .filter(Boolean)
}
