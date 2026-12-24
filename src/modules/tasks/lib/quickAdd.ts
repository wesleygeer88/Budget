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
}

const SPECIAL = /^(?:#\S+|\/\S+|@\S+|\+\S+|p[1-4])$/i

export const normalizeName = (s: string) => s.toLowerCase().replace(/[\s_-]+/g, '')

export function parseQuickAdd(text: string, today: string, opts: { noDate?: boolean } = {}): QuickParse {
  const out: QuickParse = { content: '', labels: [], reminders: [] }
  // The deadline comes out first; spaces take its place, so everything else stays where it was typed.
  text = text.replace(/\{([^{}]+)\}/, (whole, inner: string) => {
    const d = parseDue(inner, today)
    if (!d || d.recurrence || d.time) return whole
    out.deadline = d.date
    return ' '.repeat(whole.length)
  })
  // Then the reminders: "!30m", "!tomorrow 9am".
  for (const m of text.matchAll(/(?<=^|\s)!(?=\S)/g)) {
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
  const due = opts.noDate ? null : findDue(text, today, (t) => SPECIAL.test(t))
  if (due) out.due = due
  const kept: string[] = []
  let i = 0
  for (const m of text.matchAll(/\S+/g)) {
    const start = m.index!
    const tok = m[0]
    i++
    if (due && start >= due.start && start < due.end) continue
    if (tok.length > 1 && tok[0] === '#') out.project = tok.slice(1)
    else if (tok.length > 1 && tok[0] === '/' && i > 1) out.section = tok.slice(1)
    else if (tok.length > 1 && tok[0] === '@') out.labels.push(tok.slice(1))
    else if (tok.length > 1 && tok[0] === '+') out.assignee = tok.slice(1)
    else if (/^p[1-4]$/i.test(tok)) out.priority = Number(tok[1]) as 1 | 2 | 3 | 4
    else kept.push(tok)
  }
  out.content = kept.join(' ').replace(/\s+(?:on|due|by)$/i, '').trim()
  return out
}

/** Best match for a typed name: exact (ignoring case and spaces), then prefix. */
export function matchByName<T extends { name: string }>(items: T[], typed: string | undefined): T | undefined {
  if (!typed) return undefined
  const n = normalizeName(typed)
  return items.find((x) => normalizeName(x.name) === n) ?? items.find((x) => normalizeName(x.name).startsWith(n))
}

/** The lines of a pasted list, without blank lines and the bullets, numbers or check boxes in front. */
export function listLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:[-*•–◦▪]\s+|\d{1,3}[.)]\s+)?(?:\[[ xX]?\]\s+|[☐☑✓✔]\s*)?/, '').trim())
    .filter(Boolean)
}
