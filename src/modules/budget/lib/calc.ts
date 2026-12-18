import type { Category, Ledger, MonthClose, MonthKey, MonthTotal, Txn } from './model'

/** What the budget math needs: settings, categories, accounts and the monthly totals. */
export type Books = Pick<Ledger, 'settings' | 'categories' | 'accounts' | 'totals'>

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
  /** allocation - spent */
  change: number
}

export interface GoalResult {
  category: Category
  monthly: number
  spent: number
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
 * Monthly totals with some new transactions counted in. The app uses this to show a new entry in the
 * figures at once; the server's totals replace it when they arrive. Doesn't change `totals`.
 */
export function addToTotals(totals: MonthTotal[], txns: Txn[]): MonthTotal[] {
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
      next.push({ month, kind: t.kind, ...(t.categoryId ? { categoryId: t.categoryId } : {}), total: round2(t.amount), count: 1 })
    } else {
      next[i] = { ...next[i], total: round2(next[i].total + t.amount), count: next[i].count + 1 }
    }
  }
  return next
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

/** Months that have at least one transaction, oldest first. */
export function activeMonths(totals: MonthTotal[]): MonthKey[] {
  return [...byMonth(totals).keys()].sort()
}

export function goalMonthly(g: Category): number {
  if (!g.startMonth || !g.endMonth || !g.target) return 0
  const n = monthCount(g.startMonth, g.endMonth)
  if (n === 0) return 0
  return round2(Math.max(0, g.target - (g.openingBalance ?? 0)) / n)
}

function goalActive(g: Category, m: MonthKey) {
  return !!g.startMonth && !!g.endMonth && m >= g.startMonth && m <= g.endMonth
}

const active = (data: Books, kind: Category['kind']) =>
  data.categories.filter((c) => c.kind === kind && !c.archived)

export function monthSummary(data: Books, m: MonthKey): MonthSummary {
  const idx = byMonth(data.totals)
  const thisMonth = idx.get(m) ?? EMPTY
  const income = (idx.get(prevMonth(m)) ?? EMPTY).income
  const incomeReceived = thisMonth.income
  const sumBy = (categoryId: string) => thisMonth.expense.get(categoryId)?.total ?? 0

  const fixed: LineResult[] = active(data, 'fixed').map((c) => {
    const budget = c.amount ?? 0
    const hasTxns = (thisMonth.expense.get(c.id)?.count ?? 0) > 0
    // A fixed bill with no matching transaction is assumed paid as forecast.
    const actual = hasTxns ? sumBy(c.id) : budget
    return { category: c, budget, actual, net: round2(budget - actual) }
  })

  const semi: LineResult[] = active(data, 'semi').map((c) => {
    const budget =
      c.percentOfIncome != null ? round2((income * c.percentOfIncome) / 100) : (c.amount ?? 0)
    const actual = sumBy(c.id)
    return { category: c, budget, actual, net: round2(budget - actual) }
  })

  const goals: GoalResult[] = active(data, 'goal').map((c) => {
    const monthly = goalActive(c, m) ? goalMonthly(c) : 0
    const spent = sumBy(c.id)
    return { category: c, monthly, spent, change: round2(monthly - spent) }
  })

  const fixedTotal = round2(fixed.reduce((s, l) => s + l.budget, 0))
  const semiTotal = round2(semi.reduce((s, l) => s + l.budget, 0))
  const goalsTotal = round2(goals.reduce((s, g) => s + g.monthly, 0))
  const leftover = round2(income - fixedTotal - semiTotal - goalsTotal)
  const budgetNet = round2([...fixed, ...semi].reduce((s, l) => s + l.net, 0))

  const bankCats = active(data, 'bank')
  const defaultBank = bankCats.find((b) => b.isDefault) ?? bankCats[0]
  const allocations = new Map<string, number>()
  if (leftover > 0) {
    for (const b of bankCats) allocations.set(b.id, round2((leftover * (b.sharePct ?? 0)) / 100))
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
    return { category: c, allocation, spent, change: round2(allocation - spent) }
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

/** End-of-month balance of every bank and goal, counting from the budget's start month. */
export function balancesAt(data: Books, m: MonthKey): Map<string, number> {
  const bal = new Map<string, number>()
  for (const c of data.categories) {
    if (c.kind === 'bank' || c.kind === 'goal') bal.set(c.id, c.openingBalance ?? 0)
  }
  const active = byMonth(data.totals)
  for (const month of monthRange(data.settings.startMonth, m)) {
    // A month with nothing recorded (and no income from the month before) was not budgeted; skip it
    // so empty months don't pretend fixed bills were paid out of nothing.
    if (!active.has(month) && !active.has(prevMonth(month))) continue
    const s = monthSummary(data, month)
    for (const b of s.banks) bal.set(b.category.id, round2((bal.get(b.category.id) ?? 0) + b.change))
    for (const g of s.goals) bal.set(g.category.id, round2((bal.get(g.category.id) ?? 0) + g.change))
  }
  return bal
}

/** Where a goal should be by month m if saved on schedule. */
export function goalExpected(g: Category, m: MonthKey): number {
  if (!g.startMonth || !g.endMonth) return g.openingBalance ?? 0
  const end = m < g.endMonth ? m : g.endMonth
  const elapsed = m < g.startMonth ? 0 : monthCount(g.startMonth, end)
  return round2((g.openingBalance ?? 0) + goalMonthly(g) * elapsed)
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
    .filter((c) => (c.kind === 'bank' || c.kind === 'goal') && !c.archived)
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
