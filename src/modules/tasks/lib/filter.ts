import { plain } from '../../../core/find'
import { addDays, parseDue, todayLocal } from './dates'
import type { Priority, Task, TasksData } from './model'
import { withInner } from './projects'
import { normalizeName } from './quickAdd'

/**
 * Saved filters: one line that says which tasks to show.
 *   (overdue | today) & p1      #Home & !@waiting      next 7 days, no date
 * | or   & and   ! not   ( ) together   , a separate list for each part   * any letters   \ keeps the next sign as it is
 */
export interface FilterList {
  /** The part of the filter this list is for. */
  title: string
  match(t: Task): boolean
  /** What a task added to this list needs to belong there. */
  defaults: Partial<Task>
}

type Test = (t: Task) => boolean
interface Node {
  test: Test
  defaults: Partial<Task>
}

const SIGNS = '&|!(),'
export const escapeName = (name: string) => name.replace(/[&|!(),\\*]/g, '\\$&')

/** Compares a name with what was typed; * stands for any letters. */
function named(typed: string): (name: string) => boolean {
  const parts = typed.split(/(\\.|\*)/).map((p) => (p === '*' ? '.*' : normalizeName(p.replace(/^\\/, '')).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
  const re = new RegExp(`^${parts.join('')}$`)
  return (name) => re.test(normalizeName(name))
}

/** The lists a filter shows, or what's wrong with it. */
export function parseFilter(query: string, data: TasksData, today: string): FilterList[] | string {
  let text = query.trim()
  if (!text) return 'Type what to show, like: today | overdue'
  // A name with a sign in it, like #Home & Garden, works as it is.
  for (const [sign, items] of [['#', data.projects], ['/', data.sections], ['@', data.labels]] as const)
    for (const { name } of items) {
      if (escapeName(name) === name) continue
      for (let i = text.toLowerCase().indexOf(sign + name.toLowerCase()); i >= 0; i = text.toLowerCase().indexOf(sign + name.toLowerCase(), i + 1))
        text = text.slice(0, i + 1) + escapeName(name) + text.slice(i + 1 + name.length)
    }

  const tokens: string[] = []
  let word = ''
  const push = () => {
    if (word.trim()) tokens.push(word.trim())
    word = ''
  }
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\\' && i + 1 < text.length) word += text[i] + text[++i]
    else if (SIGNS.includes(text[i])) {
      push()
      tokens.push(text[i])
    } else word += text[i]
  }
  push()

  let at = 0
  let wrong = ''
  const fail = (why: string): Node => {
    wrong ||= why
    return { test: () => false, defaults: {} }
  }
  const any = (): Node => {
    let a = all()
    while (tokens[at] === '|') {
      at++
      const [x, b] = [a, all()]
      a = { test: (t) => x.test(t) || b.test(t), defaults: x.defaults }
    }
    return a
  }
  const all = (): Node => {
    let a = one()
    while (tokens[at] === '&') {
      at++
      const [x, b] = [a, one()]
      a = { test: (t) => x.test(t) && b.test(t), defaults: { ...x.defaults, ...b.defaults, labels: [...(x.defaults.labels ?? []), ...(b.defaults.labels ?? [])] } }
    }
    return a
  }
  const one = (): Node => {
    const token = tokens[at++]
    if (token === undefined) return fail('Something is missing at the end')
    if (token === '!') {
      const a = one()
      return { test: (t) => !a.test(t), defaults: {} }
    }
    if (token === '(') {
      const a = any()
      if (tokens[at++] !== ')') return fail('A ( has no ) that closes it')
      return a
    }
    if (token.length === 1 && SIGNS.includes(token)) return fail(token === ')' ? 'There is a ) too many' : `Something is missing next to ${token}`)
    return term(token, data, today) ?? fail(unknown(token.replace(/\\(.)/g, '$1')))
  }

  const lists: FilterList[] = []
  for (;;) {
    const from = at
    const node = any()
    lists.push({ title: tokens.slice(from, at).join(' ').replace(/\( | \)|! /g, (s) => s.trim()).replace(/\\(.)/g, '$1'), match: node.test, defaults: node.defaults })
    if (at >= tokens.length || wrong) break
    if (tokens[at] !== ',') {
      fail(tokens[at] === ')' ? 'There is a ) too many' : `Put & or | before “${tokens[at]}”`)
      break
    }
    at++
  }
  return wrong || lists
}

function unknown(typed: string): string {
  const kind = ({ '#': 'project', '/': 'section', '@': 'label' } as Record<string, string>)[typed[0]]
  if (kind) return `There's no ${kind} called “${typed.replace(/^[#/@]+ */, '')}”`
  const who = typed.match(/^(?:assigned to|added by|created by) ?: ?(.+)$/i)
  return who ? `There's nobody called “${who[1]}”` : `“${typed}” isn't something a filter knows`
}

/** One part of a filter: "today", "#Home", "assigned to: me". */
function term(token: string, data: TasksData, today: string): Node | null {
  const is = (test: Test, defaults: Partial<Task> = {}): Node => ({ test, defaults })
  const s = token.toLowerCase().replace(/\s+/g, ' ')

  if (/^(?:view )?all$/.test(s)) return is(() => true)

  // ---- project, section, label ----
  if (s.startsWith('#')) {
    const deep = s.startsWith('##')
    const typed = token.slice(deep ? 2 : 1).trim()
    const fits = named(typed)
    if (fits('inbox')) return is((t) => !t.project_id)
    const found = data.projects.filter((p) => fits(p.name))
    if (!found.length && !typed.includes('*')) return null
    const ids = new Set(found.flatMap((p) => (deep ? [...withInner(data.projects, p.id)] : [p.id])))
    return is((t) => !!t.project_id && ids.has(t.project_id), found.length ? { project_id: found[0].id } : {})
  }
  if (s.startsWith('/')) {
    const fits = named(token.slice(1).trim())
    const found = data.sections.filter((x) => fits(x.name))
    if (!found.length && !token.includes('*')) return null
    const ids = new Set(found.map((x) => x.id))
    return is((t) => !!t.section_id && ids.has(t.section_id), found.length ? { project_id: found[0].project_id, section_id: found[0].id } : {})
  }
  if (s.startsWith('@')) {
    const fits = named(token.slice(1).trim())
    const found = data.labels.filter((l) => fits(l.name))
    if (!found.length && !token.includes('*')) return null
    return is((t) => found.some((l) => t.labels.includes(l.id)), found.length ? { labels: [found[0].id] } : {})
  }
  if (/^no labels?$/.test(s)) return is((t) => !t.labels.length)
  if (/^no sections?$/.test(s)) return is((t) => !t.section_id)

  // ---- priority ----
  const p = s.match(/^(?:p|priority )([1-4])$/)
  if (p) return is((t) => t.priority === +p[1], { priority: +p[1] as Priority })
  if (s === 'no priority') return is((t) => t.priority === 4)

  // ---- who ----
  const who = (name: string): ((email: string | null) => boolean) | null => {
    const n = name.trim()
    if (n === 'me') return (e) => !!e && e === data.me
    if (n === 'others') return (e) => !!e && e !== data.me
    if (/^(?:nobody|no one|none)$/.test(n)) return (e) => !e
    const fits = named(n)
    const people = data.people.filter((x) => fits(x.name) || x.email.toLowerCase() === n || fits(x.name.split(' ')[0]))
    return people.length ? (e) => people.some((x) => x.email === e) : null
  }
  if (s === 'assigned') return is((t) => !!t.assignee)
  if (/^(?:unassigned|not assigned)$/.test(s)) return is((t) => !t.assignee)
  const assigned = s.match(/^assigned to ?: ?(.+)$/)
  if (assigned) {
    const fits = who(assigned[1])
    const one = data.people.filter((x) => fits?.(x.email))
    return fits && is((t) => fits(t.assignee), one.length === 1 ? { assignee: one[0].email } : {})
  }
  const added = s.match(/^(?:added|created) by ?: ?(.+)$/)
  if (added) {
    const fits = who(added[1])
    return fits && is((t) => fits(t.created_by))
  }

  // ---- words ----
  const search = token.match(/^search ?: ?(.+)$/i)
  if (search) {
    const find = search[1].replace(/\\(.)/g, '$1').toLowerCase()
    return is((t) => holds(t, find, data))
  }

  // ---- kinds of tasks ----
  if (s === 'recurring' || s === 'repeating') return is((t) => !!t.recurrence)
  if (/^sub-?tasks?$/.test(s)) return is((t) => !!t.parent_id)

  // ---- dates ----
  if (/^(?:overdue|over due|od)$/.test(s)) return is((t) => !!t.due_date && t.due_date < today)
  if (/^no (?:due )?date$/.test(s)) return is((t) => !t.due_date)
  if (s === 'no deadline') return is((t) => !t.deadline)
  if (s === 'no time') return is((t) => !!t.due_date && !t.due_time)
  const next = s.match(/^(?:next )?(\d{1,3}) days?$/) ?? (s === 'next week' ? null : s.match(/^next (\d{1,3}) days?$/))
  if (next) {
    const end = addDays(today, +next[1])
    return is((t) => !!t.due_date && t.due_date >= today && t.due_date < end, { due_date: today })
  }
  const dated = s.match(/^(?:(created|added|deadline)|(?:due|date)(?: date)?)?(?: ?(before|after))? ?: ?(.+)$/)
  const day = dayOf(dated ? dated[3] : s, today)
  if (!day) return null
  const of = dated?.[1] === 'deadline' ? (t: Task) => t.deadline : dated?.[1] ? (t: Task) => todayLocal(new Date(t.created_at)) : (t: Task) => t.due_date
  const how = dated?.[2]
  return is(
    (t) => {
      const d = of(t)
      return !!d && (how === 'before' ? d < day : how === 'after' ? d > day : d === day)
    },
    how || dated?.[1] ? {} : { due_date: day },
  )
}

/** "dec 25", "next monday", "5 days ago", "-5 days", "+2 weeks" as a day. */
function dayOf(text: string, today: string): string | null {
  const s = text.trim()
  if (s === 'yesterday') return addDays(today, -1)
  const n = s.match(/^(?:([-+])|in )?(\d{1,4}) (day|week)s?( ago)?$/)
  if (n) return addDays(today, (n[1] === '-' || n[4] ? -1 : 1) * +n[2] * (n[3] === 'week' ? 7 : 1))
  const due = parseDue(s, today)
  return due && !due.recurrence && !due.time ? due.date : null
}

/** The task's name, description or a comment has these words. */
function holds(t: Task, words: string, data: TasksData): boolean {
  const comments = data.comments.filter((c) => c.task_id === t.id).map((c) => c.text)
  return [t.content, t.description, ...comments].some((text) => plain(text).includes(plain(words)))
}

/** The same filter after a project (#), section (/) or label (@) got another name. */
export function renameInFilter(query: string, sign: '#' | '/' | '@', from: string, to: string): string {
  return query
    .split(/((?<!\\)[&|!(),])/)
    .map((part) => {
      const m = part.match(/^(\s*)(##?|\/|@)(.*?)(\s*)$/s)
      if (!m || m[2][0] !== sign || normalizeName(m[3].replace(/\\(.)/g, '$1')) !== normalizeName(from)) return part
      return `${m[1]}${m[2]}${escapeName(to)}${m[4]}`
    })
    .join('')
}
