import type { Category, Ledger, MonthClose, MonthKey, MonthlyValues, MonthTotal, Move, PastValues, Txn } from './model'

/** What the budget math needs: settings, categories, accounts, the monthly totals and money moved between banks. */
export type Books = Pick<Ledger, 'settings' | 'categories' | 'accounts' | 'totals' | 'moves'>

// ---------- months ----------

export const monthOf = (date: string): MonthKey => date.slice(0, 7)

export function addMonths(m: MonthKey, n: number): MonthKey {
  const [y, mo] = m.split('-').map(Number)
  const idx = y * 12 + (mo - 1) + n
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}`
}

export const prevMonth = (m: MonthKey) => addMonths(m, -1)
export const nextMonth = (m: MonthKey) => addMonths(m, 1)

/** Number of months from a to b inclusive (0 if b < a). */
export function monthCount(a: MonthKey, b: MonthKey): number {
  const [ay, am] = a.split('-').map(Number)
  const [by, bm] = b.split('-').map(Number)
  return Math.max(0, (by - ay) * 12 + (bm - am) + 1)
}

export function monthRange(a: MonthKey, b: MonthKey): MonthKey[] {
  const n = monthCount(a, b)
  return Array.from({ length: n }, (_, i) => addMonths(a, i))
}

export function currentMonth(now = new Date()): MonthKey {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

const round2 = (n: number) => Math.round(n * 100) / 100

// ---------- setup, month by month ----------

const MONTHLY = ['archived', 'amount', 'percentOfIncome', 'sharePct', 'isDefault', 'target', 'startMonth', 'endMonth'] as const satisfies readonly (keyof MonthlyValues)[]
/** Just the values that can differ from month to month, all of them present. */
const monthly = (v: MonthlyValues) => Object.fromEntries(MONTHLY.map((k) => [k, v[k] || (v[k] === 0 ? 0 : undefined)])) as MonthlyValues

/** A category the way it was set up in a month. */
export function at(c: Category, m: MonthKey): Category {
  const p = c.past?.find((x) => m < x.until)
  return p ? { ...c, ...monthly(p) } : c
}

/**
 * Change a category. Amounts, shares, goals and removing count from the month `from`, and earlier months keep what
 * they had; without `from` the change counts for every month. Names and the like are the same in every month.
 */
export function changeCategory(c: Category, patch: Partial<Category>, from?: MonthKey): Category {
  const next = { ...c, ...patch }
  const dated = Object.fromEntries(MONTHLY.filter((k) => k in patch).map((k) => [k, patch[k]])) as MonthlyValues
  if (!Object.keys(dated).length) return next
  let past = [...(c.past ?? [])]
  if (from && !past.some((p) => p.until === from)) past.push({ until: from, ...monthly(at(c, prevMonth(from))) })
  past.sort((a, b) => a.until.localeCompare(b.until))
  past = past.map((p) => (!from || p.until > from ? { ...p, ...dated } : p))
  return { ...next, past: tidy(past, next) }
}

/** A new category; with `from`, months before it don't have it. */
export const newCategory = (c: Category, from?: MonthKey): Category => (from ? { ...c, past: [{ until: from, archived: true }] } : c)

/** Leave out what is the same as what comes after it. */
function tidy(past: PastValues[], now: MonthlyValues): PastValues[] | undefined {
  const same = (a: MonthlyValues, b: MonthlyValues) => MONTHLY.every((k) => (a[k] || (a[k] === 0 ? 0 : undefined)) === (b[k] || (b[k] === 0 ? 0 : undefined)))
  const out: PastValues[] = []
  for (const p of [...past].reverse()) if (!same(p, out[0] ?? now)) out.unshift(p)
  return out.length ? out : undefined
}

// ---------- per-month budget ----------

export interface LineResult {
  category: Category
  budget: number
  actual: number
  /** budget - actual (positive = under budget) */
  net: number
}

export interface BankResult {
  category: Category
  allocation: number
  spent: number
  /** Moved in from other banks, minus what was moved out. */
  moved: number
  /** allocation - spent + moved */
  change: number
}

export interface GoalResult {
  category: Category
  monthly: number
  spent: number
  moved: number
  change: number
}

export interface MonthSummary {
  month: MonthKey
  /** Income received last month, which funds this month. */
  income: number
  /** Income received this month (funds next month). */
  incomeReceived: number
  fixed: LineResult[]
  semi: LineResult[]
  goals: GoalResult[]
  banks: BankResult[]
  fixedTotal: number
  semiTotal: number
  goalsTotal: number
  /** income - fixed - semi - goals: what gets split across the banks. */
  leftover: number
  /** Sum of (budget - actual) over fixed + semi lines; lands in the default bank. */
  budgetNet: number
  /** Number of expenses with no (known) category. */
  uncategorized: number
}

/** Monthly totals from a list of transactions (the server does the same with SQL). */
export function totalsFromTxns(txns: Txn[]): MonthTotal[] {
  const map = new Map<string, MonthTotal>()
  for (const t of txns) {
    const month = monthOf(t.date)
    const key = `${month}|${t.kind}|${t.categoryId ?? ''}`
    const row = map.get(key) ?? { month, kind: t.kind, categoryId: t.categoryId, total: 0, count: 0 }
    row.total = round2(row.total + t.amount)
    row.count++
    map.set(key, row)
  }
  return [...map.values()]
}

/**
 * Monthly totals with some transactions counted in, or taken out again with `sign` -1. The app uses this to show a
 * change in the figures at once; the server's totals replace it when they arrive. Doesn't change `totals`.
 */
export function addToTotals(totals: MonthTotal[], txns: Txn[], sign: 1 | -1 = 1): MonthTotal[] {
  if (!txns.length) return totals
  const key = (month: MonthKey, kind: Txn['kind'], categoryId?: string) => `${month}|${kind}|${categoryId ?? ''}`
  const next = [...totals]
  const at = new Map(next.map((r, i) => [key(r.month, r.kind, r.categoryId), i]))
  for (const t of txns) {
    const month = monthOf(t.date)
    const k = key(month, t.kind, t.categoryId)
    const i = at.get(k)
    if (i === undefined) {
      at.set(k, next.length)
      next.push({ month, kind: t.kind, ...(t.categoryId ? { categoryId: t.categoryId } : {}), total: round2(sign * t.amount), count: sign })
    } else {
      next[i] = { ...next[i], total: round2(next[i].total + sign * t.amount), count: next[i].count + sign }
    }
  }
  return next.filter((r) => r.count !== 0)
}

interface MonthIndex {
  /** Expense total and count per category ('' = none). */
  expense: Map<string, { total: number; count: number }>
  income: number
}

const indexCache = new WeakMap<MonthTotal[], Map<MonthKey, MonthIndex>>()

/** Totals grouped by month, built once per totals list. */
function byMonth(totals: MonthTotal[]): Map<MonthKey, MonthIndex> {
  let idx = indexCache.get(totals)
  if (idx) return idx
  idx = new Map()
  for (const r of totals) {
    const m = idx.get(r.month) ?? { expense: new Map(), income: 0 }
    if (r.kind === 'income') m.income = round2(m.income + r.total)
    else {
      const k = r.categoryId ?? ''
      const e = m.expense.get(k) ?? { total: 0, count: 0 }
      m.expense.set(k, { total: round2(e.total + r.total), count: e.count + r.count })
    }
    idx.set(r.month, m)
  }
  indexCache.set(totals, idx)
  return idx
}

const EMPTY: MonthIndex = { expense: new Map(), income: 0 }

const NOTHING = new Map<string, number>()
const movesCache = new WeakMap<Move[], Map<MonthKey, Map<string, number>>>()

/** Per month: what moving money added to each bank or goal (or took out of it). Built once per list. */
function movedByMonth(moves: Move[]): Map<MonthKey, Map<string, number>> {
  let idx = movesCache.get(moves)
  if (idx) return idx
  idx = new Map()
  for (const m of moves) {
    const month = idx.get(monthOf(m.date)) ?? new Map<string, number>()
    month.set(m.from, round2((month.get(m.from) ?? 0) - m.amount))
    month.set(m.to, round2((month.get(m.to) ?? 0) + m.amount))
    idx.set(monthOf(m.date), month)
  }
  movesCache.set(moves, idx)
  return idx
}

/** Months that have at least one transaction, oldest first. */
export function activeMonths(totals: MonthTotal[]): MonthKey[] {
  return [...byMonth(totals).keys()].sort()
}

/**
 * What a goal is planned to get, stretch by stretch. When its target or dates were changed along the way, what's still
 * missing then is spread over the months left.
 */
function* goalPlan(g: Category): Generator<{ from: MonthKey; to: MonthKey; perMonth: number }> {
  let saved = g.openingBalance ?? 0
  let since = ''
  for (const p of [...(g.past ?? []), { ...g, until: '9999-12' }]) {
    const { startMonth, endMonth, target } = p
    if (!p.archived && startMonth && endMonth && target) {
      const from = startMonth > since ? startMonth : since
      const left = monthCount(from, endMonth)
      const to = endMonth < prevMonth(p.until) ? endMonth : prevMonth(p.until)
      if (left > 0 && to >= from) {
        const perMonth = round2(Math.max(0, target - saved) / left)
        yield { from, to, perMonth }
        saved += perMonth * monthCount(from, to)
      }
    }
    since = p.until
  }
}

/** What a goal gets in a month. */
export function goalMonthly(g: Category, m: MonthKey): number {
  for (const p of goalPlan(g)) if (m >= p.from && m <= p.to) return p.perMonth
  return 0
}

/** Categories of a kind in a month: the ones set up then, and removed ones that something still happened in. */
const inMonth = (data: Books, kind: Category['kind'], m: MonthKey, used: (id: string) => boolean) =>
  data.categories.map((c) => at(c, m)).filter((c) => c.kind === kind && (!c.archived || used(c.id)))

export function monthSummary(data: Books, m: MonthKey): MonthSummary {
  const idx = byMonth(data.totals)
  const thisMonth = idx.get(m) ?? EMPTY
  const income = (idx.get(prevMonth(m)) ?? EMPTY).income
  const incomeReceived = thisMonth.income
  const sumBy = (categoryId: string) => thisMonth.expense.get(categoryId)?.total ?? 0
  const movedNow = movedByMonth(data.moves).get(m) ?? NOTHING

  const of = (kind: Category['kind']) => inMonth(data, kind, m, (id) => thisMonth.expense.has(id) || movedNow.has(id))

  const fixed: LineResult[] = of('fixed').map((c) => {
    const budget = c.archived ? 0 : (c.amount ?? 0)
    const hasTxns = (thisMonth.expense.get(c.id)?.count ?? 0) > 0
    // A fixed bill with no matching transaction is assumed paid as forecast.
    const actual = hasTxns ? sumBy(c.id) : budget
    return { category: c, budget, actual, net: round2(budget - actual) }
  })

  const semi: LineResult[] = of('semi').map((c) => {
    const budget = c.archived ? 0 : c.percentOfIncome != null ? round2((income * c.percentOfIncome) / 100) : (c.amount ?? 0)
    const actual = sumBy(c.id)
    return { category: c, budget, actual, net: round2(budget - actual) }
  })

  const goals: GoalResult[] = of('goal').map((c) => {
    const monthly = goalMonthly(c, m)
    const spent = sumBy(c.id)
    const moved = movedNow.get(c.id) ?? 0
    return { category: c, monthly, spent, moved, change: round2(monthly - spent + moved) }
  })

  const fixedTotal = round2(fixed.reduce((s, l) => s + l.budget, 0))
  const semiTotal = round2(semi.reduce((s, l) => s + l.budget, 0))
  const goalsTotal = round2(goals.reduce((s, g) => s + g.monthly, 0))
  const leftover = round2(income - fixedTotal - semiTotal - goalsTotal)
  const budgetNet = round2([...fixed, ...semi].reduce((s, l) => s + l.net, 0))

  const bankCats = of('bank')
  const open = bankCats.filter((b) => !b.archived)
  const defaultBank = open.find((b) => b.isDefault) ?? open[0]
  const allocations = new Map<string, number>()
  if (leftover > 0) {
    for (const b of open) allocations.set(b.id, round2((leftover * (b.sharePct ?? 0)) / 100))
  }
  const allocated = [...allocations.values()].reduce((s, v) => s + v, 0)
  if (defaultBank) {
    // Unassigned share (or a negative leftover) plus under/overspend all land in the default bank.
    const extra = round2(leftover - allocated + budgetNet)
    allocations.set(defaultBank.id, round2((allocations.get(defaultBank.id) ?? 0) + extra))
  }

  const banks: BankResult[] = bankCats.map((c) => {
    const allocation = allocations.get(c.id) ?? 0
    const spent = sumBy(c.id)
    const moved = movedNow.get(c.id) ?? 0
    return { category: c, allocation, spent, moved, change: round2(allocation - spent + moved) }
  })

  const known = new Set(data.categories.map((c) => c.id))
  let uncategorized = 0
  for (const [id, e] of thisMonth.expense) if (!id || !known.has(id)) uncategorized += e.count

  return {
    month: m,
    income,
    incomeReceived,
    fixed,
    semi,
    goals,
    banks,
    fixedTotal,
    semiTotal,
    goalsTotal,
    leftover,
    budgetNet,
    uncategorized,
  }
}

// ---------- balances over time ----------

/** What a bank or goal got, spent and held in one month. */
export interface BankMonth {
  month: MonthKey
  added: number
  spent: number
  moved: number
  balance: number
}

/** Every bank and goal, month by month from the budget's start through `m`. Months in which nothing happened are left out. */
function* bankMonths(data: Books, m: MonthKey): Generator<{ month: MonthKey; changes: (Omit<BankMonth, 'month' | 'balance'> & { id: string; change: number })[] }> {
  const active = byMonth(data.totals)
  const moves = movedByMonth(data.moves)
  for (const month of monthRange(data.settings.startMonth, m)) {
    // A month with nothing recorded (and no income from the month before) was not budgeted; skip it
    // so empty months don't pretend fixed bills were paid out of nothing. Money moved in it still moved.
    if (!active.has(month) && !active.has(prevMonth(month))) {
      const moved = moves.get(month)
      if (moved) yield { month, changes: [...moved].map(([id, v]) => ({ id, added: 0, spent: 0, moved: v, change: v })) }
      continue
    }
    const s = monthSummary(data, month)
    yield {
      month,
      changes: [
        ...s.banks.map((b) => ({ id: b.category.id, added: b.allocation, spent: b.spent, moved: b.moved, change: b.change })),
        ...s.goals.map((g) => ({ id: g.category.id, added: g.monthly, spent: g.spent, moved: g.moved, change: g.change })),
      ],
    }
  }
}

/** End-of-month balance of every bank and goal, counting from the budget's start month. */
export function balancesAt(data: Books, m: MonthKey): Map<string, number> {
  const bal = new Map<string, number>()
  for (const c of data.categories) {
    if (c.kind === 'bank' || c.kind === 'goal') bal.set(c.id, c.openingBalance ?? 0)
  }
  for (const { changes } of bankMonths(data, m)) for (const c of changes) bal.set(c.id, round2((bal.get(c.id) ?? 0) + c.change))
  return bal
}

/** How one bank or goal got to what it holds: its months through `m`, oldest first. */
export function bankHistory(data: Books, id: string, m: MonthKey): BankMonth[] {
  let balance = data.categories.find((c) => c.id === id)?.openingBalance ?? 0
  const out: BankMonth[] = []
  for (const { month, changes } of bankMonths(data, m)) {
    const c = changes.find((x) => x.id === id)
    if (!c) continue
    balance = round2(balance + c.change)
    out.push({ month, added: c.added, spent: c.spent, moved: c.moved, balance })
  }
  return out
}

/** Where a goal should be by month m if saved on schedule. */
export function goalExpected(g: Category, m: MonthKey): number {
  let saved = g.openingBalance ?? 0
  for (const p of goalPlan(g)) saved += p.perMonth * monthCount(p.from, p.to < m ? p.to : m)
  return round2(saved)
}

// ---------- month-end check ----------

export interface Reconciliation {
  month: MonthKey
  cash: number
  invested: number
  cardsOwed: number
  /** Income received this month, held in cash to fund next month. */
  reservedForNextMonth: number
  /** Positive balances of banks/goals that must be held in cash. */
  cashPromised: number
  /** Positive balances of all banks/goals. */
  totalPromised: number
  /** cash - cardsOwed - reserved - cashPromised. Negative = short. */
  cashShortOver: number
  /** everything you own - cardsOwed - reserved - all banks/goals. Negative = banks promise more than exists. */
  totalShortOver: number
  byBank: { category: Category; balance: number }[]
}

export function reconcile(data: Books, close: Pick<MonthClose, 'month' | 'balances' | 'cardsOwed'>): Reconciliation {
  const m = close.month
  let cash = 0
  let invested = 0
  for (const a of data.accounts) {
    const v = close.balances[a.id] ?? 0
    if (a.kind === 'cash') cash += v
    else if (a.kind === 'invested') invested += v
  }
  const bal = balancesAt(data, m)
  const byBank = data.categories
    .filter((c) => (c.kind === 'bank' || c.kind === 'goal') && !at(c, m).archived)
    .map((c) => ({ category: c, balance: bal.get(c.id) ?? 0 }))
  const cashPromised = round2(
    byBank.filter((b) => b.category.needsCash).reduce((s, b) => s + Math.max(0, b.balance), 0),
  )
  const totalPromised = round2(byBank.reduce((s, b) => s + Math.max(0, b.balance), 0))
  const reservedForNextMonth = monthSummary(data, m).incomeReceived
  const cardsOwed = close.cardsOwed ?? 0
  return {
    month: m,
    cash: round2(cash),
    invested: round2(invested),
    cardsOwed,
    reservedForNextMonth,
    cashPromised,
    totalPromised,
    cashShortOver: round2(cash - cardsOwed - reservedForNextMonth - cashPromised),
    totalShortOver: round2(cash + invested - cardsOwed - reservedForNextMonth - totalPromised),
    byBank,
  }
}

/** True when an expense still needs a category (none, or one that no longer exists). */
export function needsCategory(t: Txn, categories: Category[]): boolean {
  return t.kind === 'expense' && (!t.categoryId || !categories.some((c) => c.id === t.categoryId))
}
