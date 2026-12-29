/// <reference types="@cloudflare/workers-types" />
import type Anthropic from '@anthropic-ai/sdk'
import { changeCategory, monthOf, newCategory } from '../src/modules/budget/lib/calc'
import { money, monthLabel } from '../src/modules/budget/lib/format'
import { leftAfter } from '../src/modules/budget/lib/left'
import type { Category, Found, Ledger, Txn } from '../src/modules/budget/lib/model'
import { byHandPayload } from '../src/modules/routines/lib/player'
import type { RoutinesData } from '../src/modules/routines/lib/model'
import { describeRecurrence, formatDate, formatDue, nextDue, parseDue } from '../src/modules/tasks/lib/dates'
import type { Task, TasksData } from '../src/modules/tasks/lib/model'
import { get, need, SECTIONS, tool, Wrong, type Asker, type ToolAnswer } from './askRead'
import { RESOURCES, type HouseData } from './house'
import { DATE, MONTH, TIME, type Json } from './http'

/**
 * What Claude can change. Each tool works out which requests to the sections' own APIs make the change and which undo it.
 * Most changes are made right away and shown with Undo. Deleting, moving money and changing Budget's Setup are never
 * made here: they go to the browser as a proposal, and only the person's press on the button sends them.
 */

/** One request to a section's API, as the browser would send it. */
export interface Op {
  method: string
  /** With the section in front: "/tasks/items". */
  path: string
  body?: Json
}
export interface Change {
  text: string
  undo: Op[]
}
export interface Proposal extends Change {
  /** What the button says. */
  button: string
  run: Op[]
}
/** What a tool gives back to Claude, and what the person gets to see of it. */
export interface Changed extends ToolAnswer {
  change?: Change
  proposal?: Proposal
}
interface Plan extends Change {
  run: Op[]
  /** Only after the person says yes, with this on the button. */
  ask?: string
  /** For Claude: what it may want to mention. */
  note?: string
}

const text = (description: string) => ({ type: 'string', description })
const words = (description: string) => ({ type: 'array', items: { type: 'string' }, description })
const list = (properties: Record<string, unknown>, required: string[]) => ({ type: 'array', items: { type: 'object', additionalProperties: false, properties, required } })

const DUE = 'When, in words the way people type it: "tomorrow 5pm", "jan 5", "every monday", "every 3 months". "" for no date'
const TASK = {
  due: text(DUE),
  project: text('Name of an existing project, or "Inbox"'),
  priority: { type: 'integer', description: '1 (most urgent) to 4 (none)' },
  labels: words('All labels it should have, by name. New ones are made.'),
  person: text('Who it is for, by name; "" for nobody'),
  notes: text('Notes'),
  deadline: text('The day it has to be done by, YYYY-MM-DD; only when that differs from the planned day. "" for none'),
}
const TXN = {
  date: text('YYYY-MM-DD'),
  amount: { type: 'number', description: 'In dollars, more than zero; negative only for a refund' },
  description: text('Where or what, e.g. "Costco"'),
  category: text('Name of an existing category; "" when it is not clear'),
  who: text('Who paid; leave out for the person asking'),
}
const STEPS = list({ name: text('What to do'), minutes: { type: 'number', description: '0 for no set time' }, notes: text('Notes') }, ['name'])
const ROUTINE = {
  name: text('Name'),
  days: words('sun, mon, tue, wed, thu, fri, sat; all seven for every day'),
  time: text('Start time HH:MM (24 hours); "" for any time'),
  cue: text('What comes right before it, e.g. "After dinner"'),
  person: text('Only for this person, by name; "" for everyone'),
}
const KINDS = ['places', 'items', 'facts', 'maintenance', 'contacts', 'jobs', 'providers']
/** What can be deleted: where, and what brings it back. */
const DELETES = ['task', 'project', 'transaction', 'routine', 'routine_step', ...KINDS.map((k) => `house_${k}`)]

export const CHANGE_TOOLS: Anthropic.Beta.BetaTool[] = [
  tool('tasks_add', 'Add one or more tasks.', { tasks: list({ name: text('What to do'), ...TASK, part_of: text('Id of the task this is a sub-task of') }, ['name']) }, ['tasks']),
  tool('tasks_change', 'Change open tasks: rename, reschedule, move. Give only what changes.', { tasks: list({ id: text('The task id'), name: text('New name'), ...TASK }, ['id']) }, ['tasks']),
  tool('tasks_complete', 'Check off tasks. One that repeats moves to its next date.', { ids: words('Task ids') }, ['ids']),
  tool('tasks_comment', 'Add a comment to a task.', { id: text('The task id'), comment: text('The comment') }, ['id', 'comment']),
  tool('tasks_add_project', 'Make a new project in Tasks.', { name: text('Name') }, ['name']),
  tool('budget_add_transactions', 'Add money spent or received.', { transactions: list({ ...TXN, income: { type: 'boolean', description: 'true for money that came in' } }, ['date', 'amount', 'description']) }, ['transactions']),
  tool('budget_change_transactions', 'Change transactions, like giving them a category. Give only what changes.', { transactions: list({ id: text('The transaction id'), ...TXN }, ['id']) }, ['transactions']),
  tool(
    'budget_move_money',
    'Move money from one savings bank or goal to another. The person confirms it first with a button.',
    { from: text('Name of the bank or goal'), to: text('Name of the bank or goal'), amount: { type: 'number', description: 'In dollars' }, date: text('YYYY-MM-DD; today when left out'), note: text('Why') },
    ['from', 'to', 'amount'],
  ),
  tool(
    'budget_change_setup',
    "Change or add a category in Budget's Setup. Give only what changes. Amounts, shares and goals count from a month on; earlier months stay as they were. The person confirms it first with a button.",
    {
      category: text('Name of the category to change, or of the new one'),
      new_kind: { type: 'string', enum: ['fixed', 'semi', 'bank', 'goal', 'income'], description: 'Only to add a new one. fixed: a fixed bill; semi: everyday spending; bank: savings bank' },
      name: text('New name'),
      amount: { type: 'number', description: 'Monthly amount in dollars (fixed bills and everyday spending)' },
      share_percent: { type: 'number', description: "A bank's share of what is left over, in %" },
      target: { type: 'number', description: 'What a goal should reach, in dollars' },
      start_month: text('First month to save for the goal, YYYY-MM'),
      end_month: text('Last month to save for the goal, YYYY-MM'),
      full_at: { type: 'number', description: 'When a bank is full, in dollars' },
      from_month: text('The month it counts from, YYYY-MM; this month when left out'),
    },
    ['category'],
  ),
  tool('routines_add', 'Make a routine with its steps.', { ...ROUTINE, steps: STEPS }, ['name', 'steps']),
  tool(
    'routines_change',
    'Change a routine or its steps. Give only what changes.',
    { id: text('The routine id'), ...ROUTINE, add_steps: STEPS, change_steps: list({ id: text('The step id'), name: text('New name'), minutes: { type: 'number' }, notes: text('Notes') }, ['id']) },
    ['id'],
  ),
  tool('routines_mark_done', 'Mark a routine as done by the person asking, without playing it.', { id: text('The routine id'), date: text('YYYY-MM-DD; today when left out') }, ['id']),
  tool(
    'house_save',
    `Add something to the house record, or change it when there is an id. Never save door codes or passwords. Fields per kind (* needed for a new one):
places: name*, kind (room, outside, spot), parent_id (the room a spot is in), notes
items: name*, place_id, in_item_id (the bin it is in), category (by name), quantity, notes
facts: label*, value, topic (filter, shutoff, size, other), item_id or place_id it is about, notes
maintenance: name*, when ("every 3 months", in words), item_id, place_id, season, notes
contacts: name*, trade, phone, email, website, hire_again (true or false), notes
jobs: kind* (repair, project), title*, status (idea, planned, in_progress, done), item_id, place_id, contact_id, started_on, done_on, budget (dollars), warranty_until, notes
providers: name*, service (power, gas, water, trash, internet, phone, insurance, other), account_number, phone, website, notes`,
    { what: { type: 'string', enum: KINDS }, id: text('Leave out to add something new'), fields: { type: 'object', description: 'The fields; dates as YYYY-MM-DD, null clears one' } },
    ['what', 'fields'],
  ),
  tool('delete', 'Delete things of one kind. The person confirms it first with a button.', { what: { type: 'string', enum: DELETES }, ids: words('Their ids') }, ['what', 'ids']),
]

const newId = () => crypto.randomUUID()
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
const quoted = (names: string[]) => (names.length > 6 ? `${names.slice(0, 6).map((n) => `“${n}”`).join(', ')} and ${names.length - 6} more` : names.map((n) => `“${n}”`).join(', '))
const many = (n: number, one: string, more = `${one}s`) => (n === 1 ? one : `${n} ${more}`)

function rows(v: unknown, what: string): Json[] {
  if (!Array.isArray(v) || !v.length || v.length > 60 || v.some((x) => !x || typeof x !== 'object')) throw new Wrong(`${what} must be a list of 1 to 60`)
  return v as Json[]
}
function ids(v: unknown): string[] {
  if (!Array.isArray(v) || !v.length || v.length > 60 || v.some((x) => typeof x !== 'string')) throw new Wrong('ids must be a list of 1 to 60 ids')
  return [...new Set(v as string[])]
}
function find<T extends { id: string }>(all: T[], id: unknown, what: string): T {
  const x = all.find((y) => y.id === id)
  if (!x) throw new Wrong(`There is no ${what} with id ${String(id)}. Look it up first; it may be gone.`)
  return x
}
function called<T extends { name: string }>(all: T[], name: string, what: string): T {
  const x = all.find((y) => same(y.name, name))
  if (!x) throw new Wrong(`There is no ${what} called "${name}". There is: ${all.map((y) => y.name).join(', ') || 'none'}`)
  return x
}
const person = (a: Asker, name: unknown): string | null => (typeof name === 'string' && name.trim() ? called(a.people, name, 'person').email : null)
/** What the changed fields were before, to put them back. */
const before = (row: object, patch: object) => Object.fromEntries(Object.keys(patch).map((k) => [k, (row as Json)[k] ?? null]))

// ---------- tasks ----------

function due(a: Asker, words: string) {
  if (!words.trim()) return { due_date: null, due_time: null, due_string: null, recurrence: null }
  const d = parseDue(words, a.today, new Date(a.now))
  if (!d) throw new Wrong(`"${words}" isn't a date the app understands. Try "tomorrow 5pm", "jan 5" or "every 2 weeks".`)
  return { due_date: d.date, due_time: d.time ?? null, due_string: d.string, recurrence: d.recurrence ?? null }
}

/** The fields of a task from what Claude gave; labels that don't exist yet are made along the way. */
function taskFields(a: Asker, d: TasksData, t: Json, made: { run: Op[]; undo: Op[] }): Json {
  const out: Json = {}
  if (typeof t.name === 'string') out.content = t.name.trim()
  if (typeof t.due === 'string') Object.assign(out, due(a, t.due))
  if (typeof t.project === 'string') Object.assign(out, { project_id: same(t.project, 'inbox') || !t.project ? null : called(d.projects.filter((p) => !p.archived), t.project, 'project').id, section_id: null })
  if (t.priority !== undefined) out.priority = t.priority
  if (t.person !== undefined) out.assignee = person(a, t.person)
  if (typeof t.notes === 'string') out.description = t.notes
  if (t.deadline !== undefined) out.deadline = t.deadline ? need(t.deadline, DATE, 'deadline must be YYYY-MM-DD') : null
  if (Array.isArray(t.labels))
    out.labels = t.labels.map((l) => {
      const name = String(l).trim().replace(/^@/, '')
      let label = d.labels.find((x) => same(x.name, name))
      if (!label) {
        label = { id: newId(), name, color: 'gray', position: d.labels.length + 1, favorite: false }
        d.labels.push(label)
        made.run.push({ method: 'POST', path: '/tasks/labels', body: { ...label } })
        made.undo.push({ method: 'DELETE', path: `/tasks/labels/${label.id}` })
      }
      return label.id
    })
  return out
}
const said = (a: Asker, f: Json) => (f.due_date ? ` (${f.recurrence ? f.due_string : formatDue(f.due_date as string, f.due_time as string | null, a.today).label})` : '')

async function tasksAdd(a: Asker, input: Json): Promise<Plan> {
  const d = await get<TasksData>(a, '/tasks')
  const made = { run: [] as Op[], undo: [] as Op[] }
  const names: string[] = []
  const deletion = newId()
  const added: Op[] = []
  let position = Math.max(0, ...d.tasks.map((t) => t.position))
  for (const t of rows(input.tasks, 'tasks')) {
    const parent = t.part_of ? find(d.tasks.filter((x) => !x.completed_at), t.part_of, 'open task') : null
    const f = taskFields(a, d, t, made)
    if (!f.content) throw new Wrong('Each task needs a name')
    const id = newId()
    made.run.push({ method: 'POST', path: '/tasks/items', body: { ...f, ...(parent ? { parent_id: parent.id, project_id: parent.project_id, section_id: parent.section_id } : {}), id, position: ++position } })
    added.push({ method: 'POST', path: `/tasks/items/${id}/delete`, body: { deletion_id: deletion } })
    names.push(`${f.content}${said(a, f)}`)
  }
  return { text: `Added ${many(names.length, 'task')} ${quoted(names)}`, run: made.run, undo: [...added, ...made.undo] }
}

async function tasksChange(a: Asker, input: Json): Promise<Plan> {
  const d = await get<TasksData>(a, '/tasks')
  const made = { run: [] as Op[], undo: [] as Op[] }
  const back: Op[] = []
  const names: string[] = []
  for (const t of rows(input.tasks, 'tasks')) {
    const task = find(d.tasks.filter((x) => !x.completed_at), t.id, 'open task')
    const f = taskFields(a, d, t, made)
    if (!Object.keys(f).length) throw new Wrong('Nothing to change')
    made.run.push({ method: 'PATCH', path: `/tasks/items/${task.id}`, body: f })
    back.push({ method: 'PATCH', path: `/tasks/items/${task.id}`, body: before(task, f) })
    names.push(`${task.content}${said(a, f)}`)
  }
  return { text: `Changed ${many(names.length, 'task')} ${quoted(names)}`, run: made.run, undo: [...back.reverse(), ...made.undo] }
}

async function tasksComplete(a: Asker, input: Json): Promise<Plan> {
  const d = await get<TasksData>(a, '/tasks')
  const plan: Plan = { text: '', run: [], undo: [] }
  const names: string[] = []
  const list = ids(input.ids).map((id) => find<Task>(d.tasks.filter((x) => !x.completed_at), id, 'open task'))
  // A sub-task whose task is checked off as well goes along with it.
  const picked = new Set(list.map((t) => t.id))
  const around = (t: Task): boolean => !!t.parent_id && (picked.has(t.parent_id) || d.tasks.some((p) => p.id === t.parent_id && around(p)))
  for (const t of list.filter((x) => !around(x))) {
    const next = t.recurrence ? nextDue(t.recurrence, t.due_date, a.today) : null
    const id = newId()
    plan.run.push({ method: 'POST', path: `/tasks/items/${t.id}/complete`, body: { completion_id: id, ...(next ? { next_due: { date: next, time: t.due_time } } : {}) } })
    plan.undo.unshift({ method: 'POST', path: `/tasks/completions/${id}/undo` })
    names.push(`${t.content}${next ? ` (next: ${formatDate(next, a.today)})` : ''}`)
  }
  plan.text = `Checked off ${quoted(names)}`
  return plan
}

async function tasksComment(a: Asker, input: Json): Promise<Plan> {
  const task = find((await get<TasksData>(a, '/tasks')).tasks, input.id, 'task')
  const id = newId()
  return { text: `Added a comment to “${task.content}”`, run: [{ method: 'POST', path: '/tasks/comments', body: { id, task_id: task.id, text: input.comment } }], undo: [{ method: 'DELETE', path: `/tasks/comments/${id}` }] }
}

async function tasksAddProject(a: Asker, input: Json): Promise<Plan> {
  const d = await get<TasksData>(a, '/tasks')
  const name = String(input.name ?? '').trim()
  if (!name) throw new Wrong('name is required')
  if (d.projects.some((p) => same(p.name, name))) throw new Wrong(`There already is a project "${name}".`)
  const id = newId()
  return {
    text: `Made the project “${name}”`,
    run: [{ method: 'POST', path: '/tasks/projects', body: { id, name, color: 'blue', position: Math.max(0, ...d.projects.map((p) => p.position)) + 1 } }],
    undo: [{ method: 'POST', path: `/tasks/projects/${id}/delete`, body: { deletion_id: newId() } }],
  }
}

// ---------- budget ----------

const open = (b: Ledger) => b.categories.filter((c) => !c.archived)
const amountOf = (v: unknown): number => {
  if (typeof v !== 'number' || !Number.isFinite(v) || !v) throw new Wrong('amount must be a number other than zero')
  return Math.round(v * 100) / 100
}
/** A category for spending or for income, by name. */
function categoryFor(b: Ledger, name: unknown, income: boolean): string | null {
  return typeof name === 'string' && name.trim() ? called(open(b).filter((c) => (c.kind === 'income') === income), name, income ? 'income category' : 'category').id : null
}

async function addTransactions(a: Asker, input: Json): Promise<Plan> {
  const b = await get<Ledger & { me: { name: string } | null }>(a, '/budget')
  const txns: Txn[] = rows(input.transactions, 'transactions').map((t) => {
    const kind = t.income === true ? 'income' : 'expense'
    const category = categoryFor(b, t.category, kind === 'income')
    const who = typeof t.who === 'string' && t.who.trim() ? t.who.trim() : b.me?.name
    return {
      id: newId(),
      date: need(t.date, DATE, 'date must be YYYY-MM-DD'),
      amount: amountOf(t.amount),
      description: String(t.description ?? '').trim(),
      kind,
      source: 'manual',
      ...(category ? { categoryId: category } : {}),
      ...(who ? { who } : {}),
    }
  })
  const notes: string[] = []
  for (const t of txns) {
    const there = (await get<Found>(a, `/budget/search?${new URLSearchParams({ q: t.amount.toFixed(2).replace('-', ''), when: monthOf(t.date) })}`)).txns.filter((x) => x.amount === t.amount && x.kind === t.kind)
    if (there.length) notes.push(`${money(t.amount)} was already there this month: ${there.map((x) => `${x.date} ${x.description}`).join('; ')}. If it looks like the same one, say so.`)
  }
  const spent = txns.filter((t) => t.kind === 'expense')
  for (const m of new Set(spent.map((t) => monthOf(t.date)))) notes.push(leftAfter(b, spent.filter((t) => monthOf(t.date) === m)))
  const names = new Map(b.categories.map((c) => [c.id, c.name]))
  return {
    text: `Added ${txns.length === 1 ? '' : `${txns.length} transactions: `}${txns.slice(0, 6).map((t) => `${money(t.amount)}${t.kind === 'income' ? ' income' : ''} ${t.description} (${formatDate(t.date, a.today)}), ${t.categoryId ? names.get(t.categoryId) : 'no category yet'}`).join('; ')}${txns.length > 6 ? `; and ${txns.length - 6} more` : ''}`,
    run: [{ method: 'POST', path: '/budget/txns', body: { txns } }],
    undo: [{ method: 'POST', path: '/budget/txns/delete', body: { ids: txns.map((t) => t.id) } }],
    note: notes.filter(Boolean).join('\n'),
  }
}

/** Transactions by id, from any month. */
async function transactions(a: Asker, wanted: string[]): Promise<Txn[]> {
  const all = (await get<Found>(a, '/budget/search?limit=100000')).txns
  return wanted.map((id) => find(all, id, 'transaction'))
}

async function changeTransactions(a: Asker, input: Json): Promise<Plan> {
  const b = await get<Ledger>(a, '/budget')
  const given = rows(input.transactions, 'transactions')
  const plan: Plan = { text: '', run: [], undo: [] }
  const names: string[] = []
  for (const [i, t] of (await transactions(a, given.map((g) => String(g.id)))).entries()) {
    const g = given[i]
    const patch: Json = {}
    if (g.date !== undefined) patch.date = need(g.date, DATE, 'date must be YYYY-MM-DD')
    if (g.amount !== undefined) patch.amount = amountOf(g.amount)
    if (typeof g.description === 'string') patch.description = g.description
    if (g.category !== undefined) patch.categoryId = categoryFor(b, g.category, t.kind === 'income')
    if (typeof g.who === 'string') patch.who = g.who || null
    if (!Object.keys(patch).length) throw new Wrong('Nothing to change')
    if (t.batchId?.startsWith('split-') && ('amount' in patch || 'date' in patch)) throw new Wrong(`"${t.description}" is one part of a split purchase. Its amount and date are changed on the Month page, where all parts show together.`)
    plan.run.push({ method: 'PATCH', path: `/budget/txns/${t.id}`, body: { patch } })
    plan.undo.unshift({ method: 'PATCH', path: `/budget/txns/${t.id}`, body: { patch: before(t, patch) } })
    const now = [
      'amount' in patch && money(patch.amount as number),
      patch.description,
      'categoryId' in patch && (b.categories.find((c) => c.id === patch.categoryId)?.name ?? 'no category'),
      'date' in patch && formatDate(patch.date as string, a.today),
      'who' in patch && (patch.who ?? 'nobody'),
    ]
    names.push(`${money(t.amount)} ${t.description} is now ${now.filter(Boolean).join(', ')}`)
  }
  plan.text = `${names.slice(0, 6).join('; ')}${names.length > 6 ? `; and ${names.length - 6} more changed` : ''}`
  return plan
}

async function moveMoney(a: Asker, input: Json): Promise<Plan> {
  const b = await get<Ledger & { me: { name: string } | null }>(a, '/budget')
  const banks = open(b).filter((c) => c.kind === 'bank' || c.kind === 'goal')
  const [from, to] = [called(banks, String(input.from), 'bank or goal'), called(banks, String(input.to), 'bank or goal')]
  if (from.id === to.id) throw new Wrong('Choose two different banks')
  const amount = amountOf(input.amount)
  if (amount < 0) throw new Wrong('amount must be more than zero')
  const date = input.date ? need(input.date, DATE, 'date must be YYYY-MM-DD') : a.today
  const id = newId()
  return {
    ask: 'Move money',
    text: `Move ${money(amount)} from ${from.name} to ${to.name}${date === a.today ? '' : ` (${formatDate(date, a.today)})`}`,
    run: [{ method: 'POST', path: '/budget/moves', body: { id, date, amount, from: from.id, to: to.id, ...(input.note ? { note: input.note } : {}), ...(b.me?.name ? { who: b.me.name } : {}) } }],
    undo: [{ method: 'POST', path: '/budget/moves/delete', body: { ids: [id] } }],
  }
}

const FITS: Record<string, string[]> = { amount: ['fixed', 'semi'], share_percent: ['bank'], full_at: ['bank'], target: ['goal'], start_month: ['goal'], end_month: ['goal'] }

async function changeSetup(a: Asker, input: Json): Promise<Plan> {
  const b = await get<Ledger>(a, '/budget')
  const name = String(input.category ?? '').trim()
  const from = input.from_month ? need(input.from_month, MONTH, 'from_month must be YYYY-MM') : monthOf(a.today)
  const kind = input.new_kind as Category['kind'] | undefined
  if (kind && b.categories.some((c) => same(c.name, name))) throw new Wrong(`There already is a category "${name}" (perhaps removed; it can be brought back in Setup).`)
  if (kind && !name) throw new Wrong('category is required')
  const cat: Category = kind ? { id: newId(), name, kind } : called(open(b), name, 'category')
  const patch: Partial<Category> = {}
  const parts: string[] = []
  const put = (key: string, set: (v: never) => Partial<Category>, say: (v: never) => string) => {
    const v = input[key]
    if (v === undefined) return
    if (FITS[key] && !FITS[key].includes(cat.kind)) throw new Wrong(`${key} doesn't fit a ${cat.kind} category`)
    if (key.endsWith('_month')) need(v, MONTH, `${key} must be YYYY-MM`)
    else if (key !== 'name' && (typeof v !== 'number' || !Number.isFinite(v) || v < 0)) throw new Wrong(`${key} must be a number, zero or more`)
    Object.assign(patch, set(v as never))
    parts.push(say(v as never))
  }
  if (input.amount !== undefined && cat.percentOfIncome != null) throw new Wrong(`${cat.name} is ${cat.percentOfIncome}% of the income, not an amount. That is changed on the Setup page.`)
  put('name', (v: string) => ({ name: v }), (v: string) => `name “${v}”`)
  put('amount', (v: number) => ({ amount: v }), (v: number) => `${cat.amount === undefined ? '' : `${money(cat.amount)} to `}${money(v)} a month`)
  put('share_percent', (v: number) => ({ sharePct: v }), (v: number) => `share ${cat.sharePct === undefined ? '' : `${cat.sharePct}% to `}${v}%`)
  put('target', (v: number) => ({ target: v }), (v: number) => `goal ${cat.target === undefined ? '' : `${money(cat.target)} to `}${money(v)}`)
  put('start_month', (v: string) => ({ startMonth: v }), (v: string) => `saving from ${monthLabel(v)}`)
  put('end_month', (v: string) => ({ endMonth: v }), (v: string) => `saving until ${monthLabel(v)}`)
  put('full_at', (v: number) => ({ cap: v }), (v: number) => `full at ${money(v)}`)
  if (!parts.length && !kind) throw new Wrong('Nothing to change')
  const next = kind ? newCategory({ ...cat, ...patch }, from) : changeCategory(cat, patch, from)
  const dated = kind || Object.keys(patch).some((k) => k !== 'name' && k !== 'cap')
  const shares = open(b).filter((c) => c.kind === 'bank' && c.id !== cat.id).reduce((s, c) => s + (c.sharePct ?? 0), 0) + (cat.kind === 'bank' ? (next.sharePct ?? 0) : 0)
  const path = `/budget/categories/${cat.id}`
  return {
    ask: kind ? 'Add category' : 'Change Setup',
    text: `${kind ? `Add “${cat.name}” to ${{ fixed: 'Fixed bills', semi: 'Everyday spending', bank: 'Savings banks', goal: 'Savings goals', income: 'Income' }[kind]}` : `Change “${cat.name}”`}${parts.length ? `: ${parts.join(', ')}` : ''}${dated ? `, from ${monthLabel(from)}` : ''}`,
    run: [{ method: 'PUT', path, body: next as unknown as Json }],
    undo: [{ method: 'PUT', path, body: (kind ? { ...next, archived: true, past: [] } : cat) as unknown as Json }],
    note: 'share_percent' in input && shares > 100 ? `The shares of all banks would come to ${shares}%, more than 100%. Say so.` : '',
  }
}

// ---------- routines ----------

const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
function routineFields(a: Asker, r: Json): Json {
  const out: Json = {}
  if (typeof r.name === 'string') out.name = r.name.trim()
  if (Array.isArray(r.days))
    out.days_mask = r.days.reduce((m: number, d) => {
      const i = DAYS.indexOf(String(d).toLowerCase().slice(0, 3))
      if (i < 0) throw new Wrong('days are sun, mon, tue, wed, thu, fri, sat')
      return m | (1 << i)
    }, 0)
  if (r.time !== undefined) out.start_time = r.time ? need(r.time, TIME, 'time must be HH:MM') : null
  if (typeof r.cue === 'string') out.cue = r.cue
  if (r.person !== undefined) out.owner = person(a, r.person)
  return out
}
const stepFields = (s: Json): Json => ({
  ...(s.name !== undefined ? { name: s.name } : {}),
  ...(typeof s.minutes === 'number' ? { duration_sec: Math.round(s.minutes * 60) } : {}),
  ...(s.notes !== undefined ? { notes: s.notes } : {}),
})

async function routinesAdd(a: Asker, input: Json): Promise<Plan> {
  const d = await get<RoutinesData>(a, '/routines')
  const f = routineFields(a, input)
  if (!f.name) throw new Wrong('name is required')
  const id = newId()
  const steps = rows(input.steps, 'steps').map((s, i) => ({ id: newId(), duration_sec: 300, ...stepFields(s), position: i + 1 }))
  return {
    text: `Made the routine “${f.name}” with ${many(steps.length, '1 step', 'steps')}`,
    run: [{ method: 'POST', path: '/routines/routines', body: { emoji: '☀️', color: 'green', days_mask: 0, ...f, id, position: Math.max(0, ...d.routines.map((r) => r.position)) + 1, steps } }],
    undo: [{ method: 'DELETE', path: `/routines/routines/${id}` }],
  }
}

async function routinesChange(a: Asker, input: Json): Promise<Plan> {
  const d = await get<RoutinesData>(a, '/routines')
  const r = find(d.routines, input.id, 'routine')
  const mine = d.steps.filter((s) => s.routine_id === r.id)
  const plan: Plan = { text: `Changed the routine “${r.name}”`, run: [], undo: [] }
  const f = routineFields(a, input)
  if (Object.keys(f).length) {
    plan.run.push({ method: 'PATCH', path: `/routines/routines/${r.id}`, body: f })
    plan.undo.unshift({ method: 'PATCH', path: `/routines/routines/${r.id}`, body: before(r, f) })
  }
  let position = Math.max(0, ...mine.map((s) => s.position))
  for (const s of input.add_steps ? rows(input.add_steps, 'add_steps') : []) {
    const id = newId()
    plan.run.push({ method: 'POST', path: '/routines/steps', body: { duration_sec: 300, ...stepFields(s), id, routine_id: r.id, position: ++position } })
    plan.undo.unshift({ method: 'DELETE', path: `/routines/steps/${id}` })
  }
  for (const s of input.change_steps ? rows(input.change_steps, 'change_steps') : []) {
    const step = find(mine, s.id, 'step')
    const patch = stepFields(s)
    if (!Object.keys(patch).length) throw new Wrong('Nothing to change in that step')
    plan.run.push({ method: 'PATCH', path: `/routines/steps/${step.id}`, body: patch })
    plan.undo.unshift({ method: 'PATCH', path: `/routines/steps/${step.id}`, body: before(step, patch) })
  }
  if (!plan.run.length) throw new Wrong('Nothing to change')
  return plan
}

async function routinesDone(a: Asker, input: Json): Promise<Plan> {
  const d = await get<RoutinesData>(a, '/routines')
  const r = find(d.routines, input.id, 'routine')
  const date = input.date ? need(input.date, DATE, 'date must be YYYY-MM-DD') : a.today
  if (date > a.today) throw new Wrong("That day hasn't come yet")
  if (d.runs.some((x) => x.routine_id === r.id && x.local_date === date && x.status === 'done' && x.run_by === a.who)) throw new Wrong('It is already marked as done that day')
  const run = byHandPayload(r, d.steps.filter((s) => s.routine_id === r.id), date, new Date())
  return { text: `Marked “${r.name}” as done${date === a.today ? '' : ` (${formatDate(date, a.today)})`}`, run: [{ method: 'POST', path: '/routines/runs', body: run as unknown as Json }], undo: [{ method: 'DELETE', path: `/routines/runs/${run.id}` }] }
}

// ---------- house ----------

type HouseRow = Json & { id: string }
const nameOfRow = (r: Json) => String(r.name ?? r.title ?? r.label ?? '')

async function houseSave(a: Asker, input: Json): Promise<Plan> {
  const kind = String(input.what)
  if (!KINDS.includes(kind)) throw new Wrong(`what must be one of ${KINDS.join(', ')}`)
  if (!input.fields || typeof input.fields !== 'object' || Array.isArray(input.fields)) throw new Wrong('fields must be an object')
  const d = await get<HouseData>(a, '/house')
  const { category, when, budget, ...f } = input.fields as Json
  const plan: Plan = { text: '', run: [], undo: [] }
  if (kind === 'items' && typeof category === 'string' && category.trim()) {
    const known = (d.categories as { id: string; name: string }[]).find((c) => same(c.name, category))
    f.category_id = known?.id ?? newId()
    if (!known) {
      plan.run.push({ method: 'POST', path: '/house/categories', body: { id: f.category_id, name: category.trim(), position: d.categories.length + 1 } })
      plan.undo.push({ method: 'DELETE', path: `/house/categories/${f.category_id as string}` })
    }
  }
  if (kind === 'jobs' && typeof budget === 'number') f.budget_cents = Math.round(budget * 100)
  const spec = RESOURCES[kind].spec
  const unknown = Object.keys(f).filter((k) => !Object.hasOwn(spec, k))
  if (unknown.length) throw new Wrong(`${kind} have no ${unknown.join(', ')}. They have: ${Object.keys(spec).join(', ')}`)
  for (const [key, all, what] of [['place_id', d.places, 'place'], ['parent_id', d.places, 'place'], ['item_id', d.items, 'item'], ['in_item_id', d.items, 'item'], ['contact_id', d.contacts, 'contractor']] as const) if (f[key]) find(all as HouseRow[], f[key], what)
  // Moving to a place without naming a bin takes it out of the bin it was in.
  if (kind === 'items' && input.id && f.place_id && !('in_item_id' in f)) f.in_item_id = null
  if (kind === 'places' && f.parent_id) f.kind = 'spot'
  let schedule: Json = {}
  if (kind === 'maintenance' && typeof when === 'string' && when.trim()) {
    const w = due(a, when)
    schedule = { schedule: { due_date: w.due_date, due_string: w.recurrence ? describeRecurrence(w.recurrence) : w.due_string, recurrence: w.recurrence } }
  }

  if (!input.id) {
    const id = newId()
    const position = 'position' in spec ? { position: Date.now() / 1000 } : {}
    plan.run.push({ method: 'POST', path: `/house/${kind}`, body: { ...position, ...f, ...schedule, id } })
    plan.undo.unshift({ method: 'DELETE', path: `/house/${kind}/${id}` })
    plan.text = `Added “${nameOfRow(f)}”${kind === 'facts' && f.value ? `: ${String(f.value)}` : ''} to House`
    plan.note = `Its id is ${id}`
    return plan
  }
  const row = find(d[kind as 'items'] as HouseRow[], input.id, kind)
  if (!Object.keys(f).length && !schedule.schedule) throw new Wrong('Nothing to change')
  const back = before(row, f)
  if (schedule.schedule) {
    const task = row.task_id ? (await get<TasksData>(a, '/tasks')).tasks.find((t) => t.id === row.task_id) : undefined
    back.schedule = task?.due_date ? { due_date: task.due_date, due_string: task.due_string ?? '', recurrence: task.recurrence } : null
  }
  plan.run.push({ method: 'PATCH', path: `/house/${kind}/${row.id}`, body: { ...f, ...schedule } })
  plan.undo.unshift({ method: 'PATCH', path: `/house/${kind}/${row.id}`, body: back })
  plan.text = `${kind === 'items' && (f.place_id || f.in_item_id) ? 'Moved' : 'Changed'} “${nameOfRow(row)}” in House`
  return plan
}

// ---------- deleting ----------

async function remove(a: Asker, input: Json): Promise<Plan> {
  const what = String(input.what)
  const wanted = ids(input.ids)
  const done = (names: string[], run: Op[], undo: Op[]): Plan => ({ ask: 'Delete', text: `Delete ${quoted(names)}`, run, undo })
  if (what === 'transaction') {
    const txns = await transactions(a, wanted)
    return done(txns.map((t) => `${money(t.amount)} ${t.description} (${formatDate(t.date, a.today)})`), [{ method: 'POST', path: '/budget/txns/delete', body: { ids: wanted } }], [{ method: 'POST', path: '/budget/txns/restore', body: { ids: wanted } }])
  }
  if (what === 'task' || what === 'project') {
    const d = await get<TasksData>(a, '/tasks')
    const names = wanted.map((id) => {
      if (what === 'task') return find(d.tasks, id, 'task').content
      const inside = d.tasks.filter((t) => t.project_id === id && !t.completed_at).length
      return `${find(d.projects, id, 'project').name}${inside ? ` with ${many(inside, 'its open task', 'open tasks')}` : ''}`
    })
    const deletion = newId()
    return done(
      names,
      wanted.map((id) => ({ method: 'POST', path: `/tasks/${what === 'task' ? 'items' : 'projects'}/${id}/delete`, body: { deletion_id: deletion, ...(wanted.length > 1 ? { name: `${wanted.length} ${what}s` } : {}) } })),
      [{ method: 'POST', path: `/tasks/deletions/${deletion}/undo` }],
    )
  }
  const marked = (section: string, kind: string, names: string[]) =>
    done(names, wanted.map((id) => ({ method: 'DELETE', path: `/${section}/${kind}/${id}` })), wanted.map((id) => ({ method: 'POST', path: `/${section}/${kind}/${id}/restore` })).reverse())
  if (what === 'routine' || what === 'routine_step') {
    const d = await get<RoutinesData>(a, '/routines')
    return what === 'routine' ? marked('routines', 'routines', wanted.map((id) => find(d.routines, id, 'routine').name)) : marked('routines', 'steps', wanted.map((id) => find(d.steps, id, 'step').name))
  }
  const kind = what.replace(/^house_/, '')
  if (!what.startsWith('house_') || !KINDS.includes(kind)) throw new Wrong(`what must be one of ${DELETES.join(', ')}`)
  const d = await get<HouseData>(a, '/house')
  return marked('house', kind, wanted.map((id) => nameOfRow(find(d[kind as 'items'] as HouseRow[], id, kind))))
}

const TOOLS: Record<string, (a: Asker, input: Json) => Promise<Plan>> = {
  tasks_add: tasksAdd,
  tasks_change: tasksChange,
  tasks_complete: tasksComplete,
  tasks_comment: tasksComment,
  tasks_add_project: tasksAddProject,
  budget_add_transactions: addTransactions,
  budget_change_transactions: changeTransactions,
  budget_move_money: moveMoney,
  budget_change_setup: changeSetup,
  routines_add: routinesAdd,
  routines_change: routinesChange,
  routines_mark_done: routinesDone,
  house_save: houseSave,
  delete: remove,
}
export const isChange = (name: string) => Object.hasOwn(TOOLS, name)

/** Send one request to a section. */
async function send(a: Asker, op: Op): Promise<string | null> {
  const [, section] = op.path.split('/')
  const url = new URL(`https://app/api${op.path}`)
  const r = await SECTIONS[section](new Request(url, { method: op.method, body: op.body && JSON.stringify(op.body) }), a.db, a.who, op.path.slice(section.length + 1), {})
  return r.ok ? null : (((await r.json()) as { error?: string }).error ?? `Error ${r.status}`)
}

/** Make a change, or put it in front of the person when it's one they decide on. */
export async function runChange(a: Asker, name: string, input: Json): Promise<Changed> {
  let plan: Plan
  try {
    plan = await TOOLS[name](a, input)
  } catch (e) {
    if (e instanceof Wrong) return { text: e.message, error: true }
    throw e
  }
  const { text, run, undo, ask, note } = plan
  if (ask) return { text: `NOT DONE YET. The person now sees "${text}" with a button to confirm it. ${note ?? ''}`, proposal: { text, button: ask, run, undo } }
  for (const [i, op] of run.entries()) {
    const wrong = await send(a, op)
    if (!wrong) continue
    // Half of a change is worse than none: take back what was already done. Undoing what never happened changes nothing.
    if (i) for (const u of undo) await send(a, u)
    return { text: `It didn't work, and nothing was changed: ${wrong}`, error: true }
  }
  return { text: `Done: ${text}\n${note ?? ''}`.trim(), change: { text, undo } }
}
