/// <reference types="@cloudflare/workers-types" />
import { bad, DATE, ID, json, MONTH, notFound, now, readJson, type Json, type ModuleApi } from './http'
import { bump, commit as commitTo, insert, update, versionOf } from './db'
import { readReceipt } from './receiptAi'

/**
 * Budget API under /api/budget. Each transaction, category, account, rule and month-end close is its own row
 * (see migrations/0003_budget_tables.sql). The browser loads settings plus monthly totals for every month,
 * and transactions one month (or date range) at a time. Money is stored in whole cents.
 * Every change bumps budget_version so other open browsers know to reload.
 */

const KINDS = ['fixed', 'semi', 'bank', 'goal', 'income']
const ACCOUNT_KINDS = ['cash', 'invested', 'retirement']
const TXN_KINDS = ['expense', 'income']
const SOURCES = ['manual', 'import', 'legacy']
/** Rows per chunk when inserting many at once (each chunk is one JSON parameter). */
const CHUNK = 1000

/** A reason the input was refused. */
class Problem {
  msg: string
  constructor(msg: string) {
    this.msg = msg
  }
}
const no = (msg: string) => new Problem(msg)
const toCents = (v: number) => Math.round(v * 100)
const fromCents = (v: unknown) => (v == null ? undefined : (v as number) / 100)

function str(v: unknown, field: string, max: number, required = false): string | null | Problem {
  if (v == null || v === '') return required ? no(`${field} is required`) : null
  if (typeof v !== 'string') return no(`${field} must be text`)
  return v.slice(0, max)
}
function money(v: unknown, field: string): number | null | Problem {
  if (v == null || v === '') return null
  if (typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v) > 1e11) return no(`${field} must be a number`)
  return toCents(v)
}
function num(v: unknown, field: string): number | null | Problem {
  if (v == null || v === '') return null
  if (typeof v !== 'number' || !Number.isFinite(v)) return no(`${field} must be a number`)
  return v
}
const isProblem = (v: unknown): v is Problem => v instanceof Problem

// ---------- rows <-> app shapes ----------

interface CategoryRow {
  id: string
  name: string
  kind: string
  position: number
  archived: number
  amount_cents: number | null
  percent_of_income: number | null
  share_pct: number | null
  is_default: number
  needs_cash: number
  cap_cents: number | null
  opening_balance_cents: number | null
  target_cents: number | null
  start_month: string | null
  end_month: string | null
  /** What counted in earlier months, as JSON (see DATED). */
  past: string
}

/** The numbers that can differ from month to month (Category.past in the app): app name, column, and how it's stored. */
const DATED = [
  ['archived', 'archived', 'flag'],
  ['amount', 'amount_cents', 'money'],
  ['percentOfIncome', 'percent_of_income', 'num'],
  ['sharePct', 'share_pct', 'num'],
  ['isDefault', 'is_default', 'flag'],
  ['target', 'target_cents', 'money'],
  ['startMonth', 'start_month', 'month'],
  ['endMonth', 'end_month', 'month'],
] as const
const MAX_PAST = 200

function pastOut(rows: Json[]): Json[] {
  return rows.map((r) => {
    const p: Json = { until: r.until }
    for (const [name, col, type] of DATED) if (r[col] != null) p[name] = type === 'money' ? fromCents(r[col]) : type === 'flag' ? !!r[col] : r[col]
    return p
  })
}

function pastIn(v: unknown): Json[] | Problem {
  if (v == null) return []
  if (!Array.isArray(v) || v.length > MAX_PAST) return no('past must be a list')
  const out: Json[] = []
  for (const p of v as Json[]) {
    if (!p || typeof p !== 'object' || typeof p.until !== 'string' || !MONTH.test(p.until)) return no('past needs a month')
    const row: Json = { until: p.until }
    for (const [name, col, type] of DATED) {
      if (p[name] == null || p[name] === '') continue
      const x = type === 'money' ? money(p[name], name) : type === 'num' ? num(p[name], name) : type === 'flag' ? (p[name] ? 1 : null) : p[name]
      if (isProblem(x)) return x
      if (type === 'month' && (typeof x !== 'string' || !MONTH.test(x))) return no(`${name} must be YYYY-MM`)
      if (x != null) row[col] = x
    }
    out.push(row)
  }
  return out.sort((a, b) => ((a.until as string) < (b.until as string) ? -1 : 1))
}

function categoryOut(r: CategoryRow): Json {
  const c: Json = { id: r.id, name: r.name, kind: r.kind, archived: !!r.archived }
  if (r.amount_cents != null) c.amount = fromCents(r.amount_cents)
  if (r.percent_of_income != null) c.percentOfIncome = r.percent_of_income
  if (r.share_pct != null) c.sharePct = r.share_pct
  if (r.is_default) c.isDefault = true
  if (r.needs_cash) c.needsCash = true
  if (r.cap_cents != null) c.cap = fromCents(r.cap_cents)
  if (r.opening_balance_cents != null) c.openingBalance = fromCents(r.opening_balance_cents)
  if (r.target_cents != null) c.target = fromCents(r.target_cents)
  if (r.start_month) c.startMonth = r.start_month
  if (r.end_month) c.endMonth = r.end_month
  const past = JSON.parse(r.past) as Json[]
  if (past.length) c.past = pastOut(past)
  return c
}

/** A category from the app, checked. Returns the column values in CATEGORY_COLS order. */
const CATEGORY_COLS = [
  'id', 'name', 'kind', 'position', 'archived', 'amount_cents', 'percent_of_income', 'share_pct', 'is_default', 'needs_cash',
  'cap_cents', 'opening_balance_cents', 'target_cents', 'start_month', 'end_month', 'past',
] as const
function categoryIn(c: Json, position: number): unknown[] | Problem {
  if (typeof c.id !== 'string' || !ID.test(c.id)) return no('category id is not valid')
  const name = str(c.name, 'name', 200, true)
  if (isProblem(name)) return name
  if (!KINDS.includes(c.kind as string)) return no('category kind is not valid')
  const vals: unknown[] = [c.id, name, c.kind, position, c.archived ? 1 : 0]
  for (const [k, f] of [['amount', money], ['percentOfIncome', num], ['sharePct', num]] as const) {
    const v = f(c[k], k)
    if (isProblem(v)) return v
    vals.push(v)
  }
  vals.push(c.isDefault ? 1 : 0, c.needsCash ? 1 : 0)
  for (const k of ['cap', 'openingBalance', 'target']) {
    const v = money(c[k], k)
    if (isProblem(v)) return v
    vals.push(v)
  }
  for (const k of ['startMonth', 'endMonth']) {
    const v = c[k]
    if (v != null && v !== '' && (typeof v !== 'string' || !MONTH.test(v))) return no(`${k} must be YYYY-MM`)
    vals.push(v || null)
  }
  const past = pastIn(c.past)
  if (isProblem(past)) return past
  vals.push(JSON.stringify(past))
  return vals
}

function accountIn(a: Json, position: number): unknown[] | Problem {
  if (typeof a.id !== 'string' || !ID.test(a.id)) return no('account id is not valid')
  const name = str(a.name, 'name', 200, true)
  if (isProblem(name)) return name
  if (!ACCOUNT_KINDS.includes(a.kind as string)) return no('account kind is not valid')
  return [a.id, name, a.kind, position, a.archived ? 1 : 0]
}

interface TxnRow {
  id: string
  date: string
  amount_cents: number
  description: string
  kind: string
  category_id: string | null
  who: string | null
  source: string
  batch_id: string | null
}
function txnOut(r: TxnRow): Json {
  const t: Json = { id: r.id, date: r.date, amount: r.amount_cents / 100, description: r.description, kind: r.kind, source: r.source }
  if (r.category_id) t.categoryId = r.category_id
  if (r.who) t.who = r.who
  if (r.batch_id) t.batchId = r.batch_id
  return t
}

/** [id, date, month, amount_cents, description, kind, category_id, who, source, batch_id] */
function txnIn(t: Json, knownCategories: Set<string>): unknown[] | Problem {
  if (typeof t.id !== 'string' || !ID.test(t.id)) return no('transaction id is not valid')
  if (typeof t.date !== 'string' || !DATE.test(t.date)) return no('date must be YYYY-MM-DD')
  const amount = money(t.amount, 'amount')
  if (isProblem(amount) || amount == null) return no('amount must be a number')
  if (!TXN_KINDS.includes(t.kind as string)) return no('kind must be expense or income')
  const description = str(t.description, 'description', 500)
  if (isProblem(description)) return description
  const who = str(t.who, 'who', 100)
  if (isProblem(who)) return who
  const source = SOURCES.includes(t.source as string) ? t.source : 'manual'
  const batch = typeof t.batchId === 'string' && ID.test(t.batchId) ? t.batchId : null
  // A category that doesn't exist (any more) leaves the transaction uncategorized.
  const cat = typeof t.categoryId === 'string' && knownCategories.has(t.categoryId) ? t.categoryId : null
  return [t.id, t.date, t.date.slice(0, 7), amount, description ?? '', t.kind, cat, who, source, batch]
}

interface MoveRow {
  id: string
  date: string
  amount_cents: number
  from_id: string
  to_id: string
  note: string | null
  who: string | null
}
function moveOut(r: MoveRow): Json {
  const m: Json = { id: r.id, date: r.date, amount: r.amount_cents / 100, from: r.from_id, to: r.to_id }
  if (r.note) m.note = r.note
  if (r.who) m.who = r.who
  return m
}

/** Money moved between two savings banks or goals (`kinds`: what kind each category is). */
function moveIn(m: Json, kinds: Map<string, string>): (MoveRow & Json) | Problem {
  if (typeof m.id !== 'string' || !ID.test(m.id)) return no('move id is not valid')
  if (typeof m.date !== 'string' || !DATE.test(m.date)) return no('date must be YYYY-MM-DD')
  const cents = money(m.amount, 'amount')
  if (isProblem(cents) || cents == null || cents <= 0) return no('amount must be more than zero')
  for (const end of [m.from, m.to]) if (typeof end !== 'string' || !['bank', 'goal'].includes(kinds.get(end) ?? '')) return no('Money moves between savings banks and goals')
  if (m.from === m.to) return no('Choose two different banks')
  const note = str(m.note, 'note', 200)
  if (isProblem(note)) return note
  const who = str(m.who, 'who', 100)
  if (isProblem(who)) return who
  return { id: m.id, date: m.date, amount_cents: cents, from_id: m.from as string, to_id: m.to as string, note, who }
}

function ruleIn(r: Json, knownCategories: Set<string>): unknown[] | null {
  if (typeof r.pattern !== 'string' || !r.pattern.trim() || !TXN_KINDS.includes(r.kind as string)) return null
  if (typeof r.categoryId !== 'string' || !knownCategories.has(r.categoryId)) return null
  return [r.pattern.slice(0, 200), r.kind, r.categoryId]
}

// ---------- SQL builders ----------

/** Insert many rows with one statement per chunk: rows go in as a JSON array of arrays. */
function bulk(db: D1Database, sql: (cols: string) => string, rows: unknown[][], width: number, ...extra: unknown[]): D1PreparedStatement[] {
  const cols = Array.from({ length: width }, (_, i) => `json_extract(value, '$[${i}]')`).join(', ')
  const out: D1PreparedStatement[] = []
  for (let i = 0; i < rows.length; i += CHUNK) out.push(db.prepare(sql(cols)).bind(JSON.stringify(rows.slice(i, i + CHUNK)), ...extra))
  return out
}

/**
 * Inserts transaction rows from txnIn; bind the signed-in email as ?2. A row that's already there is left alone,
 * so a browser may safely send the same rows again when it never heard back.
 */
const TXN_INSERT = (cols: string) =>
  `INSERT INTO budget_txns (id, date, month, amount_cents, description, kind, category_id, who, source, batch_id, created_by, updated_by)
   SELECT ${cols}, ?2, ?2 FROM json_each(?1) WHERE 1
   ON CONFLICT(id) DO NOTHING`

/** The same, but a row that's already there is changed, and comes back when it was deleted. */
const TXN_SET = (cols: string) =>
  TXN_INSERT(cols).replace(
    'DO NOTHING',
    `DO UPDATE SET date = excluded.date, month = excluded.month, amount_cents = excluded.amount_cents, description = excluded.description, kind = excluded.kind,
     category_id = excluded.category_id, who = excluded.who, batch_id = excluded.batch_id, deleted_at = NULL,
     updated_by = excluded.updated_by, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
  )

const RULE_UPSERT = (cols: string) =>
  `INSERT INTO budget_rules (pattern, kind, category_id) SELECT ${cols} FROM json_each(?1) WHERE 1
   ON CONFLICT(pattern, kind) DO UPDATE SET category_id = excluded.category_id,
   updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`

function categoryUpsert(db: D1Database, vals: unknown[], who: string | null) {
  const set = CATEGORY_COLS.slice(1).map((c) => `${c} = excluded.${c}`).join(', ')
  return db
    .prepare(
      `INSERT INTO budget_categories (${CATEGORY_COLS.join(', ')}, updated_by) VALUES (${CATEGORY_COLS.map((_, i) => `?${i + 1}`).join(', ')}, ?${CATEGORY_COLS.length + 1})
       ON CONFLICT(id) DO UPDATE SET ${set}, updated_by = excluded.updated_by, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
    )
    .bind(...vals, who)
}

function accountUpsert(db: D1Database, vals: unknown[], who: string | null) {
  return db
    .prepare(
      `INSERT INTO budget_accounts (id, name, kind, position, archived, updated_by) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
       ON CONFLICT(id) DO UPDATE SET name = excluded.name, kind = excluded.kind, position = excluded.position,
       archived = excluded.archived, updated_by = excluded.updated_by, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
    )
    .bind(...vals, who)
}

function closeStatements(db: D1Database, c: Json, accounts: Set<string>, who: string | null): D1PreparedStatement[] | Problem {
  if (typeof c.month !== 'string' || !MONTH.test(c.month)) return no('month must be YYYY-MM')
  const cards = money(c.cardsOwed ?? 0, 'cardsOwed')
  if (isProblem(cards)) return cards
  const balances = (c.balances && typeof c.balances === 'object' ? c.balances : {}) as Record<string, unknown>
  const rows: unknown[][] = []
  for (const [id, v] of Object.entries(balances)) {
    const cents = money(v, 'balance')
    if (isProblem(cents)) return cents
    if (accounts.has(id) && cents != null) rows.push([c.month, id, cents])
  }
  const closedAt = typeof c.closedAt === 'string' ? c.closedAt.slice(0, 40) : now()
  return [
    db.prepare('DELETE FROM budget_close_balances WHERE month = ?1').bind(c.month),
    db
      .prepare(
        `INSERT INTO budget_closes (month, closed_at, cards_owed_cents, updated_by) VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT(month) DO UPDATE SET closed_at = excluded.closed_at, cards_owed_cents = excluded.cards_owed_cents,
         updated_by = excluded.updated_by, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
      )
      .bind(c.month, closedAt, cards ?? 0, who),
    ...bulk(db, (cols) => `INSERT INTO budget_close_balances (month, account_id, balance_cents) SELECT ${cols} FROM json_each(?1)`, rows, 3),
  ]
}

const commit = (db: D1Database, stmts: D1PreparedStatement[], extra: Json = {}) => commitTo(db, 'budget_version', stmts, extra)

/** Save categories from Setup, in one go. A new one goes to the end of the list; a known one keeps its place. */
async function saveCategories(db: D1Database, list: Json[], who: string | null): Promise<Response> {
  const known = await db.prepare('SELECT id, position FROM budget_categories').all<{ id: string; position: number }>()
  const at = new Map(known.results.map((r) => [r.id, r.position]))
  let next = Math.max(-1, ...at.values()) + 1
  const stmts: D1PreparedStatement[] = []
  for (const c of list) {
    const v = categoryIn(c, at.get(c.id as string) ?? next++)
    if (isProblem(v)) return bad(v.msg)
    stmts.push(categoryUpsert(db, v, who))
    // Only one bank gets the leftovers.
    if (c.isDefault) stmts.push(db.prepare('UPDATE budget_categories SET is_default = 0 WHERE id != ?1 AND is_default = 1').bind(c.id))
  }
  if (!stmts.length) return bad('Nothing to change')
  return commit(db, stmts)
}

async function idSet(db: D1Database, table: 'budget_categories' | 'budget_accounts'): Promise<Set<string>> {
  const r = await db.prepare(`SELECT id FROM ${table}`).all<{ id: string }>()
  return new Set(r.results.map((x) => x.id))
}

async function categoryKinds(db: D1Database): Promise<Map<string, string>> {
  const r = await db.prepare('SELECT id, kind FROM budget_categories').all<{ id: string; kind: string }>()
  return new Map(r.results.map((c) => [c.id, c.kind]))
}

/** Mark rows as deleted, or bring them back; doing it twice changes nothing more. */
function markDeleted(db: D1Database, table: 'budget_txns' | 'budget_moves', body: Json, deleting: boolean, who: string | null): D1PreparedStatement[] | Problem {
  const ids = (Array.isArray(body.ids) ? body.ids : []).filter((i): i is string => typeof i === 'string' && ID.test(i))
  if (!ids.length) return no('ids is required')
  return bulk(
    db,
    (cols) =>
      `UPDATE ${table} SET deleted_at = ?2, updated_by = ?3
       WHERE id IN (SELECT ${cols} FROM json_each(?1)) AND deleted_at IS ${deleting ? '' : 'NOT '}NULL`,
    ids.map((i) => [i]),
    1,
    deleting ? now() : null,
    who,
  )
}

// ---------- reads ----------

async function loadBooks(db: D1Database, who: string | null = null) {
  const [ver, settings, members, cats, accts, rules, closes, balances, totals, moves, legacy, me] = await db.batch([
    db.prepare('SELECT v FROM budget_version WHERE id = 1'),
    db.prepare('SELECT start_month FROM budget_settings WHERE id = 1'),
    db.prepare('SELECT name FROM budget_members ORDER BY position, name'),
    db.prepare('SELECT * FROM budget_categories ORDER BY position, name'),
    db.prepare('SELECT * FROM budget_accounts ORDER BY position, name'),
    db.prepare('SELECT pattern, kind, category_id FROM budget_rules ORDER BY rowid'),
    db.prepare('SELECT month, closed_at, cards_owed_cents FROM budget_closes ORDER BY month'),
    db.prepare('SELECT month, account_id, balance_cents FROM budget_close_balances'),
    db.prepare(
      `SELECT month, kind, category_id, SUM(amount_cents) AS cents, COUNT(*) AS n FROM budget_txns
       WHERE deleted_at IS NULL GROUP BY month, kind, category_id ORDER BY month`,
    ),
    db.prepare('SELECT id, date, amount_cents, from_id, to_id, note, who FROM budget_moves WHERE deleted_at IS NULL ORDER BY date, created_at, id'),
    db.prepare(`SELECT DISTINCT CAST(substr(month, 1, 4) AS INTEGER) AS y FROM budget_txns WHERE source = 'legacy' AND deleted_at IS NULL ORDER BY y`),
    db.prepare('SELECT name FROM app_people WHERE email = ?1').bind(who),
  ])
  const s = settings.results[0] as { start_month: string } | undefined
  const bal = new Map<string, Record<string, number>>()
  for (const b of balances.results as { month: string; account_id: string; balance_cents: number }[]) {
    const m = bal.get(b.month) ?? {}
    m[b.account_id] = b.balance_cents / 100
    bal.set(b.month, m)
  }
  return {
    version: (ver.results[0] as { v: number } | undefined)?.v ?? 0,
    /** false until the budget has been set up (first visit seeds it). */
    ready: !!s,
    settings: { startMonth: s?.start_month ?? '', members: (members.results as { name: string }[]).map((m) => m.name) },
    categories: (cats.results as unknown as CategoryRow[]).map(categoryOut),
    accounts: (accts.results as { id: string; name: string; kind: string; archived: number }[]).map((a) => ({
      id: a.id,
      name: a.name,
      kind: a.kind,
      ...(a.archived ? { archived: true } : {}),
    })),
    rules: (rules.results as { pattern: string; kind: string; category_id: string }[]).map((r) => ({
      pattern: r.pattern,
      categoryId: r.category_id,
      kind: r.kind,
    })),
    closes: (closes.results as { month: string; closed_at: string; cards_owed_cents: number }[]).map((c) => ({
      month: c.month,
      closedAt: c.closed_at,
      balances: bal.get(c.month) ?? {},
      cardsOwed: c.cards_owed_cents / 100,
    })),
    totals: (totals.results as { month: string; kind: string; category_id: string | null; cents: number; n: number }[]).map((t) => ({
      month: t.month,
      kind: t.kind,
      ...(t.category_id ? { categoryId: t.category_id } : {}),
      total: t.cents / 100,
      count: t.n,
    })),
    moves: (moves.results as unknown as MoveRow[]).map(moveOut),
    legacyYears: (legacy.results as { y: number }[]).map((r) => r.y),
    /** Who is looking, to fill in "who" on what they add. */
    me: who ? { email: who, name: (me.results[0] as { name: string } | undefined)?.name ?? '' } : null,
  }
}

async function loadTxns(db: D1Database, from: string, to: string): Promise<Json[]> {
  const r = await db
    .prepare('SELECT * FROM budget_txns WHERE deleted_at IS NULL AND date >= ?1 AND date <= ?2 ORDER BY date, created_at, rowid')
    .bind(from, to)
    .all<TxnRow>()
  return r.results.map(txnOut)
}

/** The parts of a purchase that's split over categories, in the order they were made. */
async function loadParts(db: D1Database, batch: string): Promise<Json[]> {
  const r = await db.prepare('SELECT * FROM budget_txns WHERE deleted_at IS NULL AND batch_id = ?1 ORDER BY created_at, rowid').bind(batch).all<TxnRow>()
  return r.results.map(txnOut)
}

/** Lower case the way SQLite does it (only A to Z), so both sides of a comparison agree. */
const lower = (s: string) => s.replace(/[A-Z]/g, (c) => c.toLowerCase())

/**
 * Transactions from any month, newest first: `q` words in the description, category or who, or an amount;
 * `category` an id, or expense / income / none (still needs one); `when` a year or a month.
 */
async function search(db: D1Database, params: URLSearchParams): Promise<{ txns: Json[]; months: { month: string; count: number; spent: number; income: number }[] } | Problem> {
  const where = ['t.deleted_at IS NULL']
  const values: unknown[] = []
  const and = (sql: string, ...v: unknown[]) => {
    where.push(sql)
    values.push(...v)
  }
  const when = params.get('when') ?? ''
  if (/^\d{4}$/.test(when)) and('t.month >= ? AND t.month <= ?', `${when}-01`, `${when}-12`)
  else if (MONTH.test(when)) and('t.month = ?', when)
  else if (when) return no('when must be a year or a month')
  const category = params.get('category') ?? ''
  if (category === 'none') and("t.kind = 'expense' AND t.category_id IS NULL")
  else if (TXN_KINDS.includes(category)) and('t.kind = ?', category)
  else if (category) and('t.category_id = ?', category)
  const who = params.get('who') ?? ''
  if (who) and('t.who = ?', who)
  for (const word of lower((params.get('q') ?? '').slice(0, 200)).split(/\s+/).filter(Boolean).slice(0, 10)) {
    const text = "instr(lower(t.description || ' ' || COALESCE(t.who, '') || ' ' || COALESCE(c.name, '')), ?) > 0"
    // "84.37" is that amount; "84" is 84 dollars and any cents.
    const amount = word.match(/^-?\$?-?(\d[\d,]*)(?:\.(\d{1,2}))?$/)
    if (!amount) and(text, word)
    else {
      const from = Number(amount[1].replace(/,/g, '')) * 100 + Number((amount[2] ?? '').padEnd(2, '0'))
      and(`(${text} OR ABS(t.amount_cents) BETWEEN ? AND ?)`, word, from, amount[2] ? from : from + 99)
    }
  }
  const asked = Number(params.get('limit') ?? 100)
  const limit = Number.isInteger(asked) && asked > 0 ? Math.min(asked, 100_000) : 100
  const table = `FROM budget_txns t LEFT JOIN budget_categories c ON c.id = t.category_id WHERE ${where.join(' AND ')}`
  const [rows, months] = await db.batch([
    db.prepare(`SELECT t.* ${table} ORDER BY t.date DESC, t.created_at DESC, t.id LIMIT ${limit}`).bind(...values),
    db
      .prepare(
        `SELECT t.month, COUNT(*) AS n, SUM(CASE WHEN t.kind = 'expense' THEN t.amount_cents ELSE 0 END) AS spent,
         SUM(CASE WHEN t.kind = 'income' THEN t.amount_cents ELSE 0 END) AS income ${table} GROUP BY t.month ORDER BY t.month DESC`,
      )
      .bind(...values),
  ])
  return {
    txns: (rows.results as unknown as TxnRow[]).map(txnOut),
    /** Everything that fits, also what's past the limit. */
    months: (months.results as { month: string; n: number; spent: number; income: number }[]).map((m) => ({ month: m.month, count: m.n, spent: m.spent / 100, income: m.income / 100 })),
  }
}

/** What was typed before and has these letters in it, each with the category it went to last; what starts with them first. */
async function namesLike(db: D1Database, typed: string, kind: string) {
  const r = await db
    .prepare(
      `SELECT description, category_id, MAX(date) FROM budget_txns
       WHERE deleted_at IS NULL AND kind = ?2 AND instr(lower(description), ?1) > 0 AND description NOT IN ('Expense', 'Income')
       GROUP BY lower(description)
       ORDER BY instr(lower(description), ?1) = 1 DESC, SUM(source = 'manual') > 0 DESC, COUNT(*) DESC, MAX(date) DESC LIMIT 5`,
    )
    .bind(lower(typed), kind)
    .all<{ description: string; category_id: string | null }>()
  return r.results.map((n) => ({ name: n.description, categoryId: n.category_id }))
}

/** The last statements that were imported, to take one back as a whole. */
async function lastImports(db: D1Database) {
  const r = await db
    .prepare(
      `SELECT batch_id, MIN(created_at) AS at, MIN(date) AS first, MAX(date) AS last, json_group_array(id) AS ids,
              SUM(CASE WHEN kind = 'expense' THEN amount_cents ELSE 0 END) AS spent, SUM(CASE WHEN kind = 'income' THEN amount_cents ELSE 0 END) AS income,
              (SELECT name FROM app_people WHERE email = created_by) AS who
       FROM budget_txns WHERE source = 'import' AND deleted_at IS NULL AND batch_id IS NOT NULL AND batch_id NOT LIKE 'split-%'
       GROUP BY batch_id HAVING COUNT(*) > 1 ORDER BY at DESC, batch_id LIMIT 5`,
    )
    .all<{ batch_id: string; at: string; first: string; last: string; ids: string; spent: number; income: number; who: string | null }>()
  return r.results.map((b) => ({ id: b.batch_id, at: b.at, first: b.first, last: b.last, ids: JSON.parse(b.ids) as string[], spent: b.spent / 100, income: b.income / 100, who: b.who }))
}

// ---------- whole-budget replace (restore a backup, start over) ----------

function replaceAll(db: D1Database, data: Json, who: string | null): D1PreparedStatement[] | Problem {
  const settings = (data.settings ?? {}) as Json
  if (typeof settings.startMonth !== 'string' || !MONTH.test(settings.startMonth)) return no('settings.startMonth must be YYYY-MM')
  const arr = (k: string) => (Array.isArray(data[k]) ? (data[k] as Json[]) : [])
  const catRows: unknown[][] = []
  for (const [i, c] of arr('categories').entries()) {
    const v = categoryIn(c, i)
    if (isProblem(v)) return v
    catRows.push(v)
  }
  const acctRows: unknown[][] = []
  for (const [i, a] of arr('accounts').entries()) {
    const v = accountIn(a, i)
    if (isProblem(v)) return v
    acctRows.push(v)
  }
  const cats = new Set(catRows.map((r) => r[0] as string))
  const accts = new Set(acctRows.map((r) => r[0] as string))
  const txnRows: unknown[][] = []
  for (const t of arr('txns')) {
    const v = txnIn(t, cats)
    if (isProblem(v)) return v
    txnRows.push(v)
  }
  const kinds = new Map(catRows.map((r) => [r[0] as string, r[2] as string]))
  const moves: Json[] = []
  for (const m of arr('moves')) {
    const v = moveIn(m, kinds)
    if (isProblem(v)) return v
    moves.push(v)
  }
  const ruleRows = arr('rules').map((r) => ruleIn(r, cats)).filter((r): r is unknown[] => !!r)
  const members = (Array.isArray(settings.members) ? settings.members : [])
    .filter((m): m is string => typeof m === 'string' && !!m.trim())
    .map((m, i) => [m.trim().slice(0, 60), i])
  const stmts: D1PreparedStatement[] = [
    db.prepare('DELETE FROM budget_close_balances'),
    db.prepare('DELETE FROM budget_closes'),
    db.prepare('DELETE FROM budget_rules'),
    db.prepare('DELETE FROM budget_txns'),
    db.prepare('DELETE FROM budget_moves'),
    db.prepare('DELETE FROM budget_categories'),
    db.prepare('DELETE FROM budget_accounts'),
    db.prepare('DELETE FROM budget_members'),
    db.prepare('DELETE FROM budget_settings'),
    db.prepare('INSERT INTO budget_settings (id, start_month, updated_by) VALUES (1, ?1, ?2)').bind(settings.startMonth, who),
    ...bulk(db, (cols) => `INSERT OR IGNORE INTO budget_members (name, position) SELECT ${cols} FROM json_each(?1)`, members, 2),
    ...bulk(db, (cols) => `INSERT INTO budget_categories (${CATEGORY_COLS.join(', ')}) SELECT ${cols} FROM json_each(?1)`, catRows, CATEGORY_COLS.length),
    ...bulk(db, (cols) => `INSERT INTO budget_accounts (id, name, kind, position, archived) SELECT ${cols} FROM json_each(?1)`, acctRows, 5),
    ...bulk(db, TXN_INSERT, txnRows, 10, who),
    ...moves.map((m) => insert(db, 'budget_moves', { ...m, created_by: who, updated_by: who })),
    ...bulk(db, RULE_UPSERT, ruleRows, 3),
  ]
  for (const c of arr('closes')) {
    const s = closeStatements(db, c, accts, who)
    if (isProblem(s)) return s
    stmts.push(...s)
  }
  return stmts
}

/**
 * House remembers which purchase something came from, what a project cost, and which category a company is paid from.
 * Replacing the budget would drop those links, so put back the ones whose other end is in the new budget too.
 */
async function relinkHouse(db: D1Database): Promise<D1PreparedStatement[]> {
  const [items, jobs, providers] = await db.batch([
    db.prepare('SELECT id, budget_txn_id AS link FROM house_items WHERE budget_txn_id IS NOT NULL'),
    db.prepare('SELECT * FROM house_job_txns'),
    db.prepare('SELECT id, budget_category_id AS link FROM house_providers WHERE budget_category_id IS NOT NULL'),
  ])
  const all = (rows: unknown[]) => JSON.stringify(rows)
  const link = (table: string, column: string, target: string, rows: unknown[]) =>
    db
      .prepare(
        `UPDATE ${table} SET ${column} = r.link
         FROM (SELECT json_extract(value, '$.id') AS id, json_extract(value, '$.link') AS link FROM json_each(?1)) AS r
         WHERE ${table}.id = r.id AND r.link IN (SELECT id FROM ${target})`,
      )
      .bind(all(rows))
  return [
    link('house_items', 'budget_txn_id', 'budget_txns', items.results),
    link('house_providers', 'budget_category_id', 'budget_categories', providers.results),
    db
      .prepare(
        `INSERT OR IGNORE INTO house_job_txns (job_id, txn_id)
         SELECT json_extract(value, '$.job_id'), json_extract(value, '$.txn_id') FROM json_each(?1)
         WHERE json_extract(value, '$.txn_id') IN (SELECT id FROM budget_txns)`,
      )
      .bind(all(jobs.results)),
  ]
}

// ---------- router ----------

export const budgetApi: ModuleApi = async (req, db, who, path, env) => {
  const method = req.method
  const url = new URL(req.url)

  // Read a receipt photo or PDF. Returns what it says; nothing is saved until the person confirms.
  if (path === '/receipt' && method === 'POST') {
    const body = await readJson(req, 21_000_000)
    if (body instanceof Response) return body
    return readReceipt(body, db, env?.ANTHROPIC_API_KEY)
  }

  if (path === '' && method === 'GET') return json(await loadBooks(db, who))

  if (path === '/version' && method === 'GET') return json({ version: await versionOf(db, 'budget_version') })

  // Transactions for a month (?month=YYYY-MM) or a date range (?from=YYYY-MM-DD&to=YYYY-MM-DD), or the parts of one purchase (?batch=split-…).
  if (path === '/txns' && method === 'GET') {
    const batch = url.searchParams.get('batch')
    if (batch) return json({ txns: await loadParts(db, batch) })
    const month = url.searchParams.get('month')
    let from = url.searchParams.get('from') ?? ''
    let to = url.searchParams.get('to') ?? ''
    if (month) {
      if (!MONTH.test(month)) return bad('month must be YYYY-MM')
      from = `${month}-01`
      to = `${month}-31`
    }
    if (!DATE.test(from) || !DATE.test(to)) return bad('Give month, or from and to')
    return json({ txns: await loadTxns(db, from, to) })
  }

  // Transactions from every month that fit what's typed and chosen on the Transactions page.
  if (path === '/search' && method === 'GET') {
    const found = await search(db, url.searchParams)
    return isProblem(found) ? bad(found.msg) : json(found)
  }

  // While typing what something was: ways to finish it.
  if (path === '/names' && method === 'GET') {
    const typed = url.searchParams.get('q')?.trim().slice(0, 80)
    const kind = url.searchParams.get('kind') ?? 'expense'
    return json({ names: typed && TXN_KINDS.includes(kind) ? await namesLike(db, typed, kind) : [] })
  }

  if (path === '/imports' && method === 'GET') return json({ imports: await lastImports(db) })

  // For Search (Ctrl+K), which works in every section: all categories by name, and the newest transactions that fit.
  if (path === '/find' && method === 'GET') {
    const q = url.searchParams.get('q')?.trim()
    const cats = await db.prepare('SELECT id, name, kind, archived FROM budget_categories ORDER BY position').all<{ id: string; name: string; kind: string; archived: number }>()
    const found = q ? await search(db, new URLSearchParams({ q, limit: '6' })) : { txns: [], months: [] }
    if (isProblem(found)) return bad(found.msg)
    return json({
      categories: cats.results.map((c) => ({ ...c, archived: !!c.archived })),
      txns: found.txns,
      count: found.months.reduce((n, m) => n + m.count, 0),
    })
  }

  // Add transactions (and remember category rules learned with them).
  if (path === '/txns' && method === 'POST') {
    const body = await readJson(req, 20_000_000)
    if (body instanceof Response) return body
    const cats = await idSet(db, 'budget_categories')
    const rows: unknown[][] = []
    for (const t of Array.isArray(body.txns) ? (body.txns as Json[]) : []) {
      const v = txnIn(t, cats)
      if (isProblem(v)) return bad(v.msg)
      rows.push(v)
    }
    const rules = (Array.isArray(body.rules) ? (body.rules as Json[]) : []).map((r) => ruleIn(r, cats)).filter((r): r is unknown[] => !!r)
    if (!rows.length && !rules.length) return bad('Nothing to add')
    return commit(db, [...bulk(db, TXN_INSERT, rows, 10, who), ...bulk(db, RULE_UPSERT, rules, 3)])
  }

  // A purchase that's split over categories, as a whole: all its parts the way they are now, and the ids of those that went away.
  if (path === '/txns' && method === 'PUT') {
    const body = await readJson(req)
    if (body instanceof Response) return body
    const cats = await idSet(db, 'budget_categories')
    const rows: unknown[][] = []
    for (const t of Array.isArray(body.txns) ? (body.txns as Json[]) : []) {
      const v = txnIn(t, cats)
      if (isProblem(v)) return bad(v.msg)
      rows.push(v)
    }
    if (!rows.length) return bad('txns is required')
    const gone = (Array.isArray(body.remove) ? body.remove : []).filter((i): i is string => typeof i === 'string' && ID.test(i))
    // Deleted by the other person in the meantime: then there's nothing left to change.
    const there = await db
      .prepare('SELECT 1 FROM budget_txns WHERE deleted_at IS NULL AND id IN (SELECT value FROM json_each(?1))')
      .bind(JSON.stringify([...rows.map((r) => r[0]), ...gone]))
      .first()
    if (!there) return notFound()
    const removed = gone.length ? markDeleted(db, 'budget_txns', { ids: gone }, true, who) : []
    if (isProblem(removed)) return bad(removed.msg)
    const rules = (Array.isArray(body.rules) ? (body.rules as Json[]) : []).map((r) => ruleIn(r, cats)).filter((r): r is unknown[] => !!r)
    return commit(db, [...bulk(db, TXN_SET, rows, 10, who), ...removed, ...bulk(db, RULE_UPSERT, rules, 3)])
  }

  // Delete transactions or moves, or bring deleted ones back. What House links to them is still linked when they come back.
  const mark = path.match(/^\/(txns|moves)\/(delete|restore)$/)
  if (mark && method === 'POST') {
    const body = await readJson(req, 2_000_000)
    if (body instanceof Response) return body
    const s = markDeleted(db, mark[1] === 'txns' ? 'budget_txns' : 'budget_moves', body, mark[2] === 'delete', who)
    return isProblem(s) ? bad(s.msg) : commit(db, s)
  }

  // One category for several transactions (or none again).
  if (path === '/txns/category' && method === 'POST') {
    const body = await readJson(req, 2_000_000)
    if (body instanceof Response) return body
    const ids = (Array.isArray(body.ids) ? body.ids : []).filter((i): i is string => typeof i === 'string' && ID.test(i))
    if (!ids.length) return bad('ids is required')
    const category = body.categoryId ?? null
    if (category !== null && !(typeof category === 'string' && (await idSet(db, 'budget_categories')).has(category))) return bad('No such category')
    return commit(
      db,
      bulk(
        db,
        (cols) =>
          `UPDATE budget_txns SET category_id = ?2, updated_by = ?3, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
           WHERE id IN (SELECT ${cols} FROM json_each(?1)) AND deleted_at IS NULL`,
        ids.map((i) => [i]),
        1,
        category,
        who,
      ),
    )
  }

  // Move money from one savings bank to another, or change that.
  if (path === '/moves' && method === 'POST') {
    const body = await readJson(req)
    if (body instanceof Response) return body
    const v = moveIn(body, await categoryKinds(db))
    return isProblem(v) ? bad(v.msg) : commit(db, [insert(db, 'budget_moves', { ...v, created_by: who, updated_by: who })])
  }
  const move = path.match(/^\/moves\/([A-Za-z0-9_-]{1,64})$/)
  if (move && method === 'PATCH') {
    const body = await readJson(req)
    if (body instanceof Response) return body
    const cur = await db.prepare('SELECT * FROM budget_moves WHERE id = ?1 AND deleted_at IS NULL').bind(move[1]).first<MoveRow>()
    if (!cur) return notFound()
    const v = moveIn({ ...moveOut(cur), ...body, id: cur.id }, await categoryKinds(db))
    return isProblem(v) ? bad(v.msg) : commit(db, [update(db, 'budget_moves', cur.id, { ...v, updated_by: who, updated_at: now() })])
  }

  const txn = path.match(/^\/txns\/([A-Za-z0-9_-]{1,64})$/)
  if (txn && method === 'PATCH') {
    const body = await readJson(req)
    if (body instanceof Response) return body
    const cur = await db.prepare('SELECT * FROM budget_txns WHERE id = ?1 AND deleted_at IS NULL').bind(txn[1]).first<TxnRow>()
    if (!cur) return notFound()
    const cats = await idSet(db, 'budget_categories')
    const patch = (body.patch && typeof body.patch === 'object' ? body.patch : {}) as Json
    const v = txnIn({ ...txnOut(cur), ...patch, id: cur.id }, cats)
    if (isProblem(v)) return bad(v.msg)
    // The other parts, when one purchase is split over several categories.
    const parts: unknown[][] = []
    for (const t of Array.isArray(body.add) ? (body.add as Json[]) : []) {
      const p = txnIn(t, cats)
      if (isProblem(p)) return bad(p.msg)
      parts.push(p)
    }
    const rules = (Array.isArray(body.rules) ? (body.rules as Json[]) : []).map((r) => ruleIn(r, cats)).filter((r): r is unknown[] => !!r)
    return commit(db, [
      db
        .prepare(
          `UPDATE budget_txns SET date = ?2, month = ?3, amount_cents = ?4, description = ?5, kind = ?6, category_id = ?7, who = ?8, batch_id = ?9,
           updated_by = ?10, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?1`,
        )
        .bind(v[0], v[1], v[2], v[3], v[4], v[5], v[6], v[7], v[9], who),
      ...bulk(db, TXN_INSERT, parts, 10, who),
      ...bulk(db, RULE_UPSERT, rules, 3),
    ])
  }

  if (path === '/categories' && method === 'PUT') {
    const body = await readJson(req)
    if (body instanceof Response) return body
    return saveCategories(db, Array.isArray(body.categories) ? (body.categories as Json[]) : [], who)
  }

  // Your own order of categories: every id, first to last.
  if (path === '/categories/order' && method === 'PUT') {
    const body = await readJson(req)
    if (body instanceof Response) return body
    const ids = (Array.isArray(body.ids) ? body.ids : []).filter((i): i is string => typeof i === 'string' && ID.test(i))
    if (!ids.length) return bad('ids is required')
    return commit(db, [
      db
        .prepare(`UPDATE budget_categories SET position = o.key, updated_by = ?2 FROM json_each(?1) AS o WHERE budget_categories.id = o.value AND position != o.key`)
        .bind(JSON.stringify(ids), who),
    ])
  }

  const cat = path.match(/^\/categories\/([A-Za-z0-9_-]{1,64})$/)
  if (cat && method === 'PUT') {
    const body = await readJson(req)
    if (body instanceof Response) return body
    return saveCategories(db, [{ ...body, id: cat[1] }], who)
  }

  const acct = path.match(/^\/accounts\/([A-Za-z0-9_-]{1,64})$/)
  if (acct && method === 'PUT') {
    const body = await readJson(req)
    if (body instanceof Response) return body
    const pos = await db
      .prepare('SELECT COALESCE((SELECT position FROM budget_accounts WHERE id = ?1), (SELECT COALESCE(MAX(position), -1) + 1 FROM budget_accounts)) AS p')
      .bind(acct[1])
      .first<{ p: number }>()
    const v = accountIn({ ...body, id: acct[1] }, pos?.p ?? 0)
    if (isProblem(v)) return bad(v.msg)
    return commit(db, [accountUpsert(db, v, who)])
  }

  if (path === '/settings' && method === 'PUT') {
    const body = await readJson(req)
    if (body instanceof Response) return body
    const stmts: D1PreparedStatement[] = []
    if ('startMonth' in body) {
      if (typeof body.startMonth !== 'string' || !MONTH.test(body.startMonth)) return bad('startMonth must be YYYY-MM')
      stmts.push(
        db
          .prepare(
            `INSERT INTO budget_settings (id, start_month, updated_by) VALUES (1, ?1, ?2)
             ON CONFLICT(id) DO UPDATE SET start_month = excluded.start_month, updated_by = excluded.updated_by,
             updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
          )
          .bind(body.startMonth, who),
      )
    }
    if (Array.isArray(body.members)) {
      const members = body.members.filter((m): m is string => typeof m === 'string' && !!m.trim()).map((m, i) => [m.trim().slice(0, 60), i])
      stmts.push(
        db.prepare('DELETE FROM budget_members'),
        ...bulk(db, (cols) => `INSERT OR IGNORE INTO budget_members (name, position) SELECT ${cols} FROM json_each(?1)`, members, 2),
      )
    }
    if (!stmts.length) return bad('Nothing to change')
    return commit(db, stmts)
  }

  const close = path.match(/^\/closes\/(\d{4}-\d{2})$/)
  if (close && method === 'PUT') {
    const body = await readJson(req)
    if (body instanceof Response) return body
    const s = closeStatements(db, { ...body, month: close[1] }, await idSet(db, 'budget_accounts'), who)
    if (isProblem(s)) return bad(s.msg)
    return commit(db, s)
  }

  if (path === '/rules' && method === 'POST') {
    const body = await readJson(req, 2_000_000)
    if (body instanceof Response) return body
    const cats = await idSet(db, 'budget_categories')
    const rules = (Array.isArray(body.rules) ? (body.rules as Json[]) : []).map((r) => ruleIn(r, cats)).filter((r): r is unknown[] => !!r)
    if (!rules.length) return bad('Nothing to add')
    return commit(db, bulk(db, RULE_UPSERT, rules, 3))
  }

  // An old yearly budget sheet: replaces that year's sheet rows, adds its categories and learned rules.
  if (path === '/legacy-year' && method === 'POST') {
    const body = await readJson(req, 20_000_000)
    if (body instanceof Response) return body
    const year = body.year
    if (typeof year !== 'number' || !Number.isInteger(year) || year < 1900 || year > 2200) return bad('year is not valid')
    const existing = await db.prepare('SELECT id, position FROM budget_categories').all<{ id: string; position: number }>()
    const have = new Set(existing.results.map((r) => r.id))
    let next = existing.results.reduce((m, r) => Math.max(m, r.position), -1) + 1
    const incoming = Array.isArray(body.categories) ? (body.categories as Json[]) : []
    const replace = body.replaceCategories === true
    const stmts: D1PreparedStatement[] = []
    const keep = new Set<string>()
    for (const [i, c] of incoming.entries()) {
      if (!replace && typeof c.id === 'string' && have.has(c.id)) continue
      const v = categoryIn(c, replace ? i : next++)
      if (isProblem(v)) return bad(v.msg)
      stmts.push(categoryUpsert(db, v, who))
      keep.add(v[0] as string)
    }
    // Using the sheet as the setup: categories it doesn't have are archived (past rows keep them).
    if (replace)
      for (const id of have)
        if (!keep.has(id)) stmts.push(db.prepare('UPDATE budget_categories SET archived = 1 WHERE id = ?1').bind(id))
    const cats = new Set([...have, ...keep])
    const rows: unknown[][] = []
    for (const t of Array.isArray(body.txns) ? (body.txns as Json[]) : []) {
      const v = txnIn({ ...t, source: 'legacy' }, cats)
      if (isProblem(v)) return bad(v.msg)
      if (!(v[1] as string).startsWith(`${year}-`)) return bad(`Every row must be in ${year}`)
      rows.push(v)
    }
    const rules = (Array.isArray(body.rules) ? (body.rules as Json[]) : []).map((r) => ruleIn(r, cats)).filter((r): r is unknown[] => !!r)
    stmts.push(
      db.prepare(`DELETE FROM budget_txns WHERE source = 'legacy' AND month >= ?1 AND month <= ?2`).bind(`${year}-01`, `${year}-12`),
      ...bulk(db, TXN_INSERT, rows, 10, who),
      ...bulk(db, RULE_UPSERT, rules, 3),
    )
    return commit(db, stmts)
  }

  // Everything in one file (the backup format).
  if (path === '/export' && method === 'GET') {
    const b = await loadBooks(db)
    const all = await db.prepare('SELECT * FROM budget_txns WHERE deleted_at IS NULL ORDER BY date, created_at, id').all<TxnRow>()
    return json({
      version: 1,
      settings: b.settings,
      categories: b.categories,
      accounts: b.accounts,
      closes: b.closes,
      rules: b.rules,
      moves: b.moves,
      txns: all.results.map(txnOut),
    })
  }

  // Replace the whole budget with a backup (or a fresh setup). `onlyIfEmpty` seeds a brand-new budget.
  if (path === '/restore' && method === 'POST') {
    const body = await readJson(req, 50_000_000)
    if (body instanceof Response) return body
    if (body.onlyIfEmpty) {
      const has = await db.prepare('SELECT 1 FROM budget_settings WHERE id = 1').first()
      if (has) return json({ ok: true, skipped: true })
    }
    const data = (body.data ?? {}) as Json
    if (data.version !== 1) return bad('Not a budget backup')
    const stmts = replaceAll(db, data, who)
    if (isProblem(stmts)) return bad(stmts.msg)
    return commit(db, [...stmts, ...(await relinkHouse(db)), bump(db, 'house_version')])
  }

  // The old one-document-per-month storage is gone; refuse writes from browsers still running the old app.
  if (path === '/config' || path.startsWith('/months/')) return json({ error: 'This page is out of date. Reload it.' }, 410)

  return notFound()
}
