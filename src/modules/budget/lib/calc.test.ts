import { describe, expect, it } from 'vitest'
import { addMonths, balancesAt as balancesAtBooks, goalMonthly, monthCount, monthSummary as monthSummaryBooks, reconcile as reconcileBooks, totalsFromTxns } from './calc'
import type { BudgetData, Category, MonthClose, MonthKey, Txn } from './model'

// The math works on monthly totals; these wrappers build them from plain transactions.
const books = (d: BudgetData) => ({ ...d, totals: totalsFromTxns(d.txns) })
const monthSummary = (d: BudgetData, m: MonthKey) => monthSummaryBooks(books(d), m)
const balancesAt = (d: BudgetData, m: MonthKey) => balancesAtBooks(books(d), m)
const reconcile = (d: BudgetData, c: Pick<MonthClose, 'month' | 'balances' | 'cardsOwed'>) => reconcileBooks(books(d), c)

const c = (id: string, kind: Category['kind'], extra: Partial<Category> = {}): Category => ({ id, name: id, kind, ...extra })
let n = 0
const t = (date: string, amount: number, categoryId?: string, kind: Txn['kind'] = 'expense'): Txn => ({
  id: String(n++), date, amount, categoryId, kind, description: 'x', source: 'manual',
})

function data(txns: Txn[]): BudgetData {
  return {
    version: 1,
    settings: { startMonth: '2027-01', members: [] },
    categories: [
      c('mortgage', 'fixed', { amount: 2000 }),
      c('groceries', 'semi', { amount: 500 }),
      c('tithing', 'semi', { percentOfIncome: 10 }),
      c('vacation', 'bank', { sharePct: 50, needsCash: true }),
      c('invest', 'bank', { sharePct: 30 }),
      c('general', 'bank', { isDefault: true, needsCash: true }),
      c('baby', 'goal', { target: 1200, startMonth: '2027-01', endMonth: '2027-12', needsCash: true }),
      c('pay', 'income'),
    ],
    accounts: [
      { id: 'chk', name: 'Checking', kind: 'cash' },
      { id: 'stk', name: 'Stocks', kind: 'invested' },
      { id: 'ret', name: 'Retirement', kind: 'retirement' },
    ],
    txns,
    closes: [],
    rules: [],
  }
}

describe('months', () => {
  it('adds months across years', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01')
    expect(addMonths('2027-01', -1)).toBe('2026-12')
    expect(monthCount('2027-01', '2027-12')).toBe(12)
  })
})

describe('monthSummary', () => {
  const d = data([
    t('2026-12-15', 5000, 'pay', 'income'), // funds January
    t('2027-01-03', 400, 'groceries'),
    t('2027-01-05', 600, 'tithing'),
    t('2027-01-09', 100, 'vacation'),
    t('2027-01-20', 4000, 'pay', 'income'), // funds February
    t('2027-01-21', 12, undefined),
  ])
  const s = monthSummary(d, '2027-01')

  it('uses last month income', () => {
    expect(s.income).toBe(5000)
    expect(s.incomeReceived).toBe(4000)
  })
  it('budgets tithing at 10% of income', () => {
    expect(s.semi.find((l) => l.category.id === 'tithing')!.budget).toBe(500)
  })
  it('assumes fixed bills are paid as forecast when no transaction exists', () => {
    expect(s.fixed[0].actual).toBe(2000)
  })
  it('splits leftover by % and sends the rest plus under/overspend to the default bank', () => {
    // leftover = 5000 - 2000 - (500 + 500) - 100 (goal) = 1900
    expect(s.leftover).toBe(1900)
    const bank = (id: string) => s.banks.find((b) => b.category.id === id)!
    expect(bank('vacation').allocation).toBe(950)
    expect(bank('vacation').change).toBe(850)
    expect(bank('invest').allocation).toBe(570)
    // general: 20% of 1900 = 380, budgetNet = groceries +100, tithing -100 => 0
    expect(bank('general').allocation).toBe(380)
  })
  it('flags uncategorized spending', () => {
    expect(s.uncategorized).toBe(1)
  })
  it('goal monthly amount spreads the target over its months', () => {
    expect(goalMonthly(d.categories.find((x) => x.id === 'baby')!)).toBe(100)
  })
  it('a negative leftover (plus any underspend) all lands in the default bank', () => {
    const d2 = data([t('2026-12-01', 1000, 'pay', 'income')])
    const s2 = monthSummary(d2, '2027-01')
    expect(s2.banks.find((b) => b.category.id === 'vacation')!.allocation).toBe(0)
    expect(s2.banks.find((b) => b.category.id === 'general')!.allocation).toBe(s2.leftover + s2.budgetNet)
  })
})

describe('balances and reconciliation', () => {
  const d = data([t('2026-12-15', 5000, 'pay', 'income'), t('2027-01-20', 4000, 'pay', 'income')])
  it('accumulates bank changes from the start month', () => {
    const b = balancesAt(d, '2027-01')
    expect(b.get('vacation')).toBe(950)
    expect(b.get('baby')).toBe(100)
  })
  it('compares cash against cash-backed banks and next month income', () => {
    const r = reconcile(d, { month: '2027-01', balances: { chk: 5000, stk: 10000, ret: 99999 }, cardsOwed: 200 })
    // cash promised = vacation 950 + general (380 + budgetNet 1000) + baby 100 = 2430
    expect(r.cashPromised).toBe(2430)
    expect(r.reservedForNextMonth).toBe(4000)
    expect(r.cashShortOver).toBe(5000 - 200 - 4000 - 2430)
    expect(r.invested).toBe(10000) // retirement excluded
  })
})

import { learnFromHistory, matchRule, merchantKey } from './rules'
describe('rules', () => {
  it('normalizes merchant names', () => {
    expect(merchantKey('SQ *VISAGGIOS #1234 HARRISBURG PA')).toBe('visaggios harrisburg')
    expect(merchantKey('COSTCO WHSE #0123')).toBe('costco whse')
  })
  it('learns the most common category per merchant from history', () => {
    const h = [t('2026-01-01', 5, 'groceries'), t('2026-01-02', 5, 'groceries'), t('2026-01-03', 5, 'vacation')]
    h.forEach((x) => (x.description = 'costco'))
    const rules = learnFromHistory([], h)
    expect(matchRule(rules, 'COSTCO WHSE #0123', 'expense')?.categoryId).toBe('groceries')
  })
})

describe('empty months', () => {
  it('are skipped when balances are added up', () => {
    const d = data([t('2026-12-15', 5000, 'pay', 'income')])
    expect(balancesAt(d, '2027-06').get('vacation')).toBe(950)
  })
})

import { addToTotals } from './calc'
describe('addToTotals', () => {
  const base = totalsFromTxns([t('2027-01-03', 400, 'groceries'), t('2027-01-05', 600, 'tithing')])

  it('adds a new entry to its month and category at once', () => {
    const next = addToTotals(base, [t('2027-01-10', 84.12, 'groceries')])
    const g = next.find((r) => r.month === '2027-01' && r.kind === 'expense' && r.categoryId === 'groceries')!
    expect(g.total).toBe(484.12)
    expect(g.count).toBe(2)
  })

  it('starts a new total for a month or category that had none, and keeps income and uncategorized apart', () => {
    const next = addToTotals(base, [
      t('2027-02-01', 50, 'groceries'),
      t('2027-01-20', 4000, 'pay', 'income'),
      t('2027-01-21', 12, undefined),
    ])
    expect(next).toHaveLength(base.length + 3)
    expect(next.find((r) => r.month === '2027-02')).toMatchObject({ kind: 'expense', categoryId: 'groceries', total: 50, count: 1 })
    expect(next.find((r) => r.kind === 'income')).toMatchObject({ month: '2027-01', total: 4000 })
    expect(next.find((r) => r.kind === 'expense' && !r.categoryId)).toMatchObject({ total: 12, count: 1 })
  })

  it('leaves the totals it was given untouched', () => {
    const copy = JSON.parse(JSON.stringify(base))
    addToTotals(base, [t('2027-01-10', 84.12, 'groceries')])
    expect(base).toEqual(copy)
    expect(addToTotals(base, [])).toBe(base)
  })

  it('gives the same month figures as totals counted from scratch', () => {
    const before = [t('2026-12-15', 5000, 'pay', 'income'), t('2027-01-03', 400, 'groceries'), t('2027-01-05', 600, 'tithing')]
    const added = [t('2027-01-10', 84.12, 'groceries'), t('2027-01-11', 100, 'vacation'), t('2027-01-12', -20, 'groceries')]
    const d = data(before)
    const quick = monthSummaryBooks({ ...d, totals: addToTotals(totalsFromTxns(before), added) }, '2027-01')
    const full = monthSummaryBooks({ ...d, totals: totalsFromTxns([...before, ...added]) }, '2027-01')
    expect(quick).toEqual(full)
  })
})
