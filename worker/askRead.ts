/// <reference types="@cloudflare/workers-types" />
import type Anthropic from '@anthropic-ai/sdk'
import { mentions } from '../src/core/find'
import { balancesAt, goalExpected, monthOf, monthRange, monthSummary, needsCategory, reconcile } from '../src/modules/budget/lib/calc'
import { money } from '../src/modules/budget/lib/format'
import type { Found, Ledger, Txn } from '../src/modules/budget/lib/model'
import { breakNow, breaksOf, completionRate, daysOff, runsFor, scheduledOn, streaks, todayState } from '../src/modules/routines/lib/derive'
import type { RoutinesData } from '../src/modules/routines/lib/model'
import { addDays, describeDays, humanDuration, minutesOf } from '../src/modules/routines/lib/time'
import { parseFilter } from '../src/modules/tasks/lib/filter'
import type { Completion, Task, TasksData } from '../src/modules/tasks/lib/model'
import { budgetApi } from './budget'
import { houseApi } from './house'
import { describeHouse } from './houseAi'
import { DATE, MONTH, type Json, type ModuleApi } from './http'
import { routinesApi } from './routines'
import { tasksApi } from './tasks'

/** What Claude can look up. Everything is read through the sections' own APIs and worked out with their own code. */

export interface Asker {
  db: D1Database
  who: string | null
  /** The person's own day, and day and time. The server's clock is in UTC. */
  today: string
  now: string
  zone: string
  people: { email: string; name: string }[]
}
export interface ToolAnswer {
  text: string
  error?: boolean
}

const text = (description: string) => ({ type: 'string' as const, description })
export const tool = (name: string, description: string, properties: Record<string, unknown> = {}, required: string[] = []): Anthropic.Beta.BetaTool => ({
  name,
  description,
  input_schema: { type: 'object', additionalProperties: false, properties, required },
})

export const READ_TOOLS: Anthropic.Beta.BetaTool[] = [
  tool(
    'budget_month',
    'One month of the budget: income, every category with its budget, what was spent and what is left, what each savings bank and goal got and holds at the end of that month, and the month-end check if it was done. Use this for "how much is left for…", "how are we doing", and bank or goal balances.',
    { month: text('YYYY-MM') },
    ['month'],
  ),
  tool(
    'budget_transactions',
    'Find transactions, with the total per month of everything that fits. Give words (in the description, the category or who paid; or an amount), a category, dates, or a combination. All of them have to fit.',
    {
      words: text('e.g. "costco" or "84.37"'),
      category: text('The name of a category; or "none" for expenses that still need one, "expense" or "income" for all of a kind'),
      from: text('First day, YYYY-MM-DD'),
      to: text('Last day, YYYY-MM-DD'),
    },
  ),
  tool('budget_spending_by_month', 'What was spent per category in each month of a period, for comparing months, trends and averages.', { from: text('First month, YYYY-MM'), to: text('Last month, YYYY-MM') }, ['from', 'to']),
  tool(
    'tasks_open',
    'Open tasks with their date, project, priority, labels, person, notes and comments, plus the names of all projects and labels. Without a filter: all of them. The filter is the app\'s own language: today, overdue, tomorrow, next 7 days, no date, p1 to p4, #Project, @label, assigned to: Name, search: word; joined with & (and), | (or), ! (not) and ( ).',
    { filter: text('e.g. "today | overdue" or "#Home & p1"') },
  ),
  tool('tasks_completed', 'Tasks that were finished in a period, with when and by whom.', { from: text('First day, YYYY-MM-DD'), to: text('Last day, YYYY-MM-DD') }, ['from', 'to']),
  tool('routines', 'All routines with their days, time, steps and how long they take, where each stands today for the person asking, their streaks, and how often they were done in the last 28 days.'),
  tool('house', 'The whole house record: places, things and where they are, facts like sizes and filters, maintenance, contractors, repairs and projects, and service providers.'),
]

export const SECTIONS: Record<string, ModuleApi> = { budget: budgetApi, tasks: tasksApi, routines: routinesApi, house: houseApi }

/** Reads from a section the way the browser does: `path` is "/budget" or "/budget/search?q=…". */
export async function get<T>(a: Asker, path: string): Promise<T> {
  const url = new URL(`https://app/api${path}`)
  const [, , section] = url.pathname.split('/')
  const r = await SECTIONS[section](new Request(url), a.db, a.who, url.pathname.slice(`/api/${section}`.length), {})
  const body = (await r.json()) as T & { error?: string }
  if (!r.ok) throw new Wrong(body.error ?? `Error ${r.status}`)
  return body
}

/** Something Claude asked for that can't be; it reads why and tries again. */
export class Wrong extends Error {}

/** A moment (UTC) on the person's own clock, as YYYY-MM-DDTHH:MM. */
export function onClock(at: string, zone: string): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
      .formatToParts(new Date(at))
      .map((x) => [x.type, x.value]),
  )
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`
}

const nameOf = (a: Asker, email: string | null) => (email ? (a.people.find((p) => p.email === email)?.name ?? email.split('@')[0]) : '')

/** At most so many lines, saying how many are left out. */
function lines(all: string[], max: number): string {
  if (!all.length) return '(none)'
  return [...all.slice(0, max), ...(all.length > max ? [`(and ${all.length - max} more, not shown)`] : [])].join('\n')
}

export const need = (v: unknown, re: RegExp, what: string): string => {
  if (typeof v !== 'string' || !re.test(v)) throw new Wrong(`${what}`)
  return v
}

// ---------- budget ----------

async function budgetMonth(a: Asker, input: Json): Promise<string> {
  const m = need(input.month, MONTH, 'month must be YYYY-MM')
  const b = await get<Ledger>(a, '/budget')
  if (!b.settings.startMonth) return 'The budget has not been set up yet.'
  const s = monthSummary(b, m)
  const bal = balancesAt(b, m)
  const line = (l: (typeof s.fixed)[number]) => `${l.category.name}: budget ${money(l.budget)}, spent ${money(l.actual)}, ${l.net < 0 ? `over by ${money(-l.net)}` : `left ${money(l.net)}`}${l.category.archived ? ' (category was removed)' : ''}`
  const moved = (n: number) => (n ? `, moved ${n > 0 ? 'in' : 'out'} ${money(Math.abs(n))}` : '')
  const out = [
    `BUDGET FOR ${m}${m < b.settings.startMonth ? ` (before the budget's first month, ${b.settings.startMonth})` : m > monthOf(a.today) ? ' (a month still to come)' : m === monthOf(a.today) ? ' (this month, still running)' : ''}`,
    `Income that pays for this month (came in the month before): ${money(s.income)}`,
    `Income that came in this month (pays for next month): ${money(s.incomeReceived)}`,
    `Fixed bills ${money(s.fixedTotal)} + everyday spending ${money(s.semiTotal)} + goals ${money(s.goalsTotal)}; left over for the banks: ${money(s.leftover)}`,
    '',
    'EVERYDAY SPENDING',
    ...(s.semi.length ? s.semi.map(line) : ['(none)']),
    '',
    'FIXED BILLS (one with no transaction yet counts as paid at its budget)',
    ...(s.fixed.length ? s.fixed.map(line) : ['(none)']),
    '',
    'SAVINGS BANKS (balance is at the end of this month, counting what is known now)',
    ...(s.banks.length ? s.banks.map((x) => `${x.category.name}: balance ${money(bal.get(x.category.id) ?? 0)}; this month got ${money(x.allocation)}, spent ${money(x.spent)}${moved(x.moved)}${x.category.cap ? `; full at ${money(x.category.cap)}` : ''}`) : ['(none)']),
    '',
    'SAVINGS GOALS',
    ...(s.goals.length
      ? s.goals.map(
          (x) =>
            `${x.category.name}: saved ${money(bal.get(x.category.id) ?? 0)}${x.category.target ? ` of ${money(x.category.target)}` : ''}${x.category.endMonth ? ` by ${x.category.endMonth}` : ''}; on schedule would be ${money(goalExpected(x.category, m))}; this month got ${money(x.monthly)}, spent ${money(x.spent)}${moved(x.moved)}`,
        )
      : ['(none)']),
  ]
  if (s.uncategorized) out.push('', `Expenses that still need a category, not counted above: ${s.uncategorized}`)
  const close = b.closes.find((c) => c.month === m)
  if (close) {
    const r = reconcile(b, close)
    const by = (n: number) => (n < 0 ? `short by ${money(-n)}` : `over by ${money(n)}`)
    out.push('', `MONTH-END CHECK: cash ${money(r.cash)}, invested ${money(r.invested)}, owed on cards ${money(r.cardsOwed)}. Cash is ${by(r.cashShortOver)}; everything together is ${by(r.totalShortOver)}.`)
  }
  return out.join('\n')
}

const TXNS_SHOWN = 60

async function budgetTransactions(a: Asker, input: Json): Promise<string> {
  const b = await get<Ledger>(a, '/budget')
  const names = new Map(b.categories.map((c) => [c.id, c.name]))
  const words = typeof input.words === 'string' ? input.words.trim() : ''
  const asked = typeof input.category === 'string' ? input.category.trim() : ''
  let category = asked.toLowerCase()
  if (asked && !['none', 'expense', 'income'].includes(category)) {
    const c = b.categories.find((x) => x.name.toLowerCase() === category) ?? b.categories.find((x) => mentions(asked)(x.name))
    if (!c) throw new Wrong(`There is no category "${asked}". The categories: ${b.categories.map((x) => x.name).join(', ')}`)
    category = c.id
  }
  const from = input.from ? need(input.from, DATE, 'from must be YYYY-MM-DD') : ''
  const to = input.to ? need(input.to, DATE, 'to must be YYYY-MM-DD') : ''
  // The Transactions page's own search, over every month; then the days that were asked for.
  const params = new URLSearchParams({ q: words, category, limit: '100000' })
  const all = (await get<Found>(a, `/budget/search?${params}`)).txns
  const found = all.filter((t) => (!from || t.date >= from) && (!to || t.date <= to))
  if (!found.length) return 'No transactions fit.'
  const months = new Map<string, { n: number; spent: number; income: number }>()
  for (const t of found) {
    const x = months.get(monthOf(t.date)) ?? { n: 0, spent: 0, income: 0 }
    x.n++
    x[t.kind === 'income' ? 'income' : 'spent'] += Math.round(t.amount * 100)
    months.set(monthOf(t.date), x)
  }
  const sums = (x: { spent: number; income: number }) => [x.spent && `spent ${money(x.spent / 100)}`, x.income && `income ${money(x.income / 100)}`].filter(Boolean).join(', ') || money(0)
  const total = [...months.values()].reduce((s, x) => ({ spent: s.spent + x.spent, income: s.income + x.income }), { spent: 0, income: 0 })
  const row = (t: Txn) =>
    `${t.id} | ${t.date} | ${money(t.amount)}${t.kind === 'income' ? ' income' : ''} | ${t.description} | ${needsCategory(t, b.categories) ? 'needs a category' : (names.get(t.categoryId ?? '') ?? '')}${t.who ? ` | ${t.who}` : ''}`
  return [
    `${found.length} transactions, together: ${sums(total)}`,
    ...(months.size > 1 ? ['PER MONTH', ...[...months].map(([m, x]) => `${m}: ${x.n}, ${sums(x)}`)] : []),
    'NEWEST FIRST (id | date | amount | description | category | who); a negative amount is a refund',
    lines(found.map(row), TXNS_SHOWN),
  ].join('\n')
}

async function budgetByMonth(a: Asker, input: Json): Promise<string> {
  const from = need(input.from, MONTH, 'from must be YYYY-MM')
  const to = need(input.to, MONTH, 'to must be YYYY-MM')
  const months = monthRange(from, to)
  if (!months.length || months.length > 36) throw new Wrong('Give a period of 1 to 36 months')
  const b = await get<Ledger>(a, '/budget')
  const rows = b.categories
    .filter((c) => c.kind !== 'income')
    .flatMap((c) => {
      const mine = months.map((m) => b.totals.find((t) => t.month === m && t.kind === 'expense' && t.categoryId === c.id)?.total ?? 0)
      const total = mine.reduce((s, n) => s + n, 0)
      return mine.some(Boolean) ? [`${c.name} | ${mine.map((n) => n.toFixed(2)).join(' | ')} | ${total.toFixed(2)} | ${(total / months.length).toFixed(2)}`] : []
    })
  const sum = (kind: string, m: string) => b.totals.filter((t) => t.month === m && t.kind === kind).reduce((s, t) => s + t.total, 0)
  return [
    `SPENT PER CATEGORY, in dollars (category | ${months.join(' | ')} | total | average a month)`,
    ...rows,
    `All spending, also without a category | ${months.map((m) => sum('expense', m).toFixed(2)).join(' | ')}`,
    `Income received | ${months.map((m) => sum('income', m).toFixed(2)).join(' | ')}`,
    ...(months.includes(monthOf(a.today)) ? [`${monthOf(a.today)} is still running.`] : []),
  ].join('\n')
}

// ---------- tasks ----------

const TASKS_SHOWN = 200

async function tasksOpen(a: Asker, input: Json): Promise<string> {
  const d = await get<TasksData>(a, '/tasks')
  // Filters like "added today" go by the person's own day.
  d.tasks = d.tasks.map((t) => ({ ...t, created_at: onClock(t.created_at, a.zone) }))
  const filter = typeof input.filter === 'string' ? input.filter.trim() : ''
  let open = d.tasks.filter((t) => !t.completed_at)
  if (filter) {
    const lists = parseFilter(filter, d, a.today)
    if (typeof lists === 'string') throw new Wrong(`The filter doesn't work: ${lists}`)
    open = open.filter((t) => lists.some((l) => l.match(t)))
  }
  const [projects, sections, labels, all] = [d.projects, d.sections, d.labels, d.tasks].map((l) => new Map((l as { id: string }[]).map((x) => [x.id, x])))
  const name = (m: Map<string, unknown>, id: string | null) => (id ? ((m.get(id) as { name: string } | undefined)?.name ?? '') : '')
  open.sort((x, y) => (x.due_date ?? '9').localeCompare(y.due_date ?? '9') || (x.due_time ?? '99').localeCompare(y.due_time ?? '99') || x.priority - y.priority)
  const row = (t: Task) =>
    [
      t.id,
      t.content,
      t.due_date ? `date ${t.due_date}${t.due_time ? ` ${t.due_time}` : ''}${t.due_date < a.today ? ' (overdue)' : ''}` : 'no date',
      `in ${[name(projects, t.project_id) || 'Inbox', name(sections, t.section_id)].filter(Boolean).join(' / ')}`,
      t.recurrence && `repeats: ${t.due_string}`,
      t.deadline && `deadline ${t.deadline}`,
      t.priority < 4 && `p${t.priority}`,
      t.labels.length > 0 && t.labels.map((l) => `@${name(labels, l)}`).join(' '),
      t.assignee && `for ${nameOf(a, t.assignee)}`,
      t.parent_id && `part of "${(all.get(t.parent_id) as Task | undefined)?.content ?? ''}"`,
      t.description && `notes: ${t.description.slice(0, 500)}`,
      ...(open.length <= 20 ? d.comments.filter((c) => c.task_id === t.id).map((c) => `comment by ${nameOf(a, c.created_by)}: ${c.text.slice(0, 500)}`) : []),
    ]
      .filter(Boolean)
      .join(' | ')
  return [
    `${open.length} open tasks${filter ? ` for "${filter}"` : ''}, by date (id | name | the rest)`,
    lines(open.map(row), TASKS_SHOWN),
    '',
    `PROJECTS: ${['Inbox', ...d.projects.map((p) => `${p.name}${p.archived ? ' (archived)' : ''} [${p.id}]`)].join(', ')}`,
    `LABELS: ${d.labels.map((l) => l.name).join(', ') || '(none)'}`,
  ].join('\n')
}

async function tasksCompleted(a: Asker, input: Json): Promise<string> {
  const from = need(input.from, DATE, 'from must be YYYY-MM-DD')
  const to = need(input.to, DATE, 'to must be YYYY-MM-DD')
  const d = await get<TasksData>(a, '/tasks')
  const projects = new Map(d.projects.map((p) => [p.id, p.name]))
  const all: Completion[] = [...d.completions]
  let page = d.completions
  for (let i = 0; i < 10 && page.length && onClock(page.at(-1)!.completed_at, a.zone).slice(0, 10) >= from; i++) {
    page = (await get<{ completions: Completion[] }>(a, `/tasks/completions?before=${encodeURIComponent(page.at(-1)!.completed_at)}`)).completions
    all.push(...page)
  }
  const done = all.map((c) => ({ ...c, at: onClock(c.completed_at, a.zone) })).filter((c) => c.at.slice(0, 10) >= from && c.at.slice(0, 10) <= to)
  const per = new Map<string, number>()
  for (const c of done) per.set(nameOf(a, c.completed_by) || 'someone', (per.get(nameOf(a, c.completed_by) || 'someone') ?? 0) + 1)
  return [
    `${done.length} tasks finished from ${from} to ${to}${done.length ? ` (${[...per].map(([n, k]) => `${n} ${k}`).join(', ')})` : ''}`,
    lines(done.map((c) => `${c.at.replace('T', ' ')} | ${c.content} | ${projects.get(c.project_id ?? '') ?? 'Inbox'} | ${nameOf(a, c.completed_by)}`), 150),
  ].join('\n')
}

// ---------- routines ----------

const STATE = { done: 'done today', partial: 'started today, not finished', now: 'planned about now, not done yet', later: 'still to come today', missed: "today's time has passed, not done", anytime: 'any time today, not done yet', off: 'day off today' }

async function routines(a: Asker): Promise<string> {
  const d = await get<RoutinesData>(a, '/routines')
  const list = d.routines.filter((r) => !r.archived)
  if (!list.length) return 'There are no routines yet.'
  const nowMin = minutesOf(a.now.slice(11))
  return list
    .map((r) => {
      const steps = d.steps.filter((s) => s.routine_id === r.id)
      // Someone else's own routine counts for them; the rest counts for the person asking.
      const person = r.owner ?? a.who
      const runs = runsFor(d.runs, person, d.routines)
      const off = daysOff(breaksOf(d.breaks, r, person))
      const mine = { ...r, created_at: onClock(r.created_at, a.zone) }
      const s = streaks(runs, r, a.today, off)
      const rate = completionRate(runs, mine, addDays(a.today, -27), a.today, a.today, off)
      const last = d.runs.find((x) => x.routine_id === r.id && x.status === 'done')
      const pause = breakNow(d.breaks, r, person, a.today)
      return [
        `${r.name} [${r.id}]${r.owner ? ` (only for ${nameOf(a, r.owner)})` : r.either ? ' (shared; one of them doing it is enough)' : ' (for everyone)'}`,
        `  When: ${describeDays(r.days_mask)}${r.start_time ? ` at ${r.start_time}` : ', any time'}${r.cue ? `; ${r.cue}` : ''}`,
        `  Today: ${scheduledOn(r, a.today) || runs.some((x) => x.routine_id === r.id && x.local_date === a.today) ? STATE[todayState(r, steps, runs, a.today, nowMin, off(a.today))] : 'not planned today'}${pause ? `; on a break until ${pause.to_date}` : ''}`,
        `  Streak: ${s.current} now, best ${s.best}; done ${rate.done} of ${rate.scheduled} planned times in the last 28 days${last ? `; last finished ${last.local_date} by ${nameOf(a, last.run_by)}` : ''}`,
        `  Steps: ${steps.map((x) => `${x.name} [${x.id}]${x.duration_sec ? ` (${humanDuration(x.duration_sec)})` : ''}`).join(', ') || '(none)'}`,
      ].join('\n')
    })
    .join('\n')
}

// ---------- house ----------

type HouseRows = Parameters<typeof describeHouse>[0]

async function house(a: Asker): Promise<string> {
  const d = await get<HouseRows>(a, '/house')
  // Places and items have their id in the record itself.
  const idsOf = (['facts', 'maintenance', 'contacts', 'jobs', 'providers'] as const).filter((k) => d[k].length)
  return [describeHouse(d), ...idsOf.flatMap((k) => ['', `IDS OF ${k}`, ...d[k].map((r) => `${r.id as string} | ${(r.name ?? r.title ?? r.label) as string}`)])].join('\n')
}

const TOOLS: Record<string, (a: Asker, input: Json) => Promise<string>> = {
  budget_month: budgetMonth,
  budget_transactions: budgetTransactions,
  budget_spending_by_month: budgetByMonth,
  tasks_open: tasksOpen,
  tasks_completed: tasksCompleted,
  routines,
  house,
}

export async function runRead(a: Asker, name: string, input: Json): Promise<ToolAnswer> {
  const run = Object.hasOwn(TOOLS, name) ? TOOLS[name] : undefined
  if (!run) return { text: `There is no tool ${name}`, error: true }
  try {
    return { text: await run(a, input) }
  } catch (e) {
    if (e instanceof Wrong) return { text: e.message, error: true }
    throw e
  }
}
