import { describe, expect, it } from 'vitest'
import {
  addMonths, at, balancesAt as balancesAtBooks, bankHistory, changeCategory, goalExpected, goalMonthly, monthCount, monthSummary as monthSummaryBooks, newCategory,
  reconcile as reconcileBooks, totalsFromTxns,
} from './calc'
import type { BudgetData, Category, MonthClose, MonthKey, Txn } from './model'

// The math works on monthly totals; these wrappers build them from plain transactions.
const books = (d: BudgetData) => ({ ...d, moves: d.moves ?? [], totals: totalsFromTxns(d.txns) })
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
    const baby = d.categories.find((x) => x.id === 'baby')!
    expect(goalMonthly(baby, '2027-03')).toBe(100)
    expect(goalMonthly(baby, '2028-01')).toBe(0)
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
    const d = books(data(before))
    const quick = monthSummaryBooks({ ...d, totals: addToTotals(totalsFromTxns(before), added) }, '2027-01')
    const full = monthSummaryBooks({ ...d, totals: totalsFromTxns([...before, ...added]) }, '2027-01')
    expect(quick).toEqual(full)
  })
})

describe('taking transactions out of the totals again', () => {
  it('gives the totals from before', () => {
    const before = totalsFromTxns([t('2027-01-03', 400, 'groceries')])
    const added = [t('2027-01-10', 84.12, 'groceries'), t('2027-02-01', 9.99, 'groceries'), t('2027-01-11', 5, undefined)]
    expect(addToTotals(addToTotals(before, added), added, -1)).toEqual(before)
  })
})

describe('changes in Setup count from a month', () => {
  const net = c('net', 'fixed', { amount: 60 })

  it('months before keep the old amount', () => {
    const next = changeCategory(net, { amount: 65 }, '2027-03')
    expect([at(next, '2027-02').amount, at(next, '2027-03').amount, at(next, '2028-01').amount]).toEqual([60, 65, 65])
  })
  it('typing an amount digit by digit is one change', () => {
    const typed = changeCategory(changeCategory(net, { amount: 6 }, '2027-03'), { amount: 65 }, '2027-03')
    expect(typed).toEqual(changeCategory(net, { amount: 65 }, '2027-03'))
  })
  it('putting the old amount back leaves nothing behind', () => {
    expect(changeCategory(changeCategory(net, { amount: 65 }, '2027-03'), { amount: 60 }, '2027-03')).toEqual(net)
  })
  it('a change for every month reaches back past earlier changes', () => {
    const next = changeCategory(changeCategory(net, { amount: 65 }, '2027-03'), { amount: 70 })
    expect([at(next, '2027-01').amount, at(next, '2027-03').amount]).toEqual([70, 70])
    expect(next.past).toBeUndefined()
  })
  it('a change from now on also wins over one planned for later', () => {
    const planned = changeCategory(net, { amount: 80 }, '2027-06')
    const next = changeCategory(planned, { amount: 65 }, '2027-03')
    expect([at(next, '2027-02').amount, at(next, '2027-03').amount, at(next, '2027-06').amount]).toEqual([60, 65, 65])
  })
  it('a name is the same in every month', () => {
    const next = changeCategory(changeCategory(net, { amount: 65 }, '2027-03'), { name: 'Fiber' }, '2027-03')
    expect(at(next, '2027-01')).toMatchObject({ name: 'Fiber', amount: 60 })
  })
  it('a share of zero and no amount at all are told apart from the values around them', () => {
    const next = changeCategory(c('car', 'bank', { sharePct: 20 }), { sharePct: undefined }, '2027-03')
    expect([at(next, '2027-02').sharePct, at(next, '2027-03').sharePct]).toEqual([20, undefined])
    expect(at(changeCategory(c('car', 'bank'), { sharePct: 0 }, '2027-03'), '2027-02').sharePct).toBeUndefined()
  })

  const withCategories = (categories: Category[], txns: Txn[]) => ({ ...data(txns), categories })
  it('a removed bill still counts in the months it was paid', () => {
    const cats = [c('loan', 'fixed', { amount: 250 }), c('general', 'bank', { isDefault: true })]
    const txns = [t('2026-12-15', 1000, 'pay', 'income'), t('2027-01-15', 1000, 'pay', 'income'), t('2027-02-15', 1000, 'pay', 'income')]
    const removed = withCategories([changeCategory(cats[0], { archived: true }, '2027-03'), cats[1]], txns)
    expect(monthSummary(removed, '2027-02')).toMatchObject({ fixed: [{ budget: 250, actual: 250 }], fixedTotal: 250, leftover: 750 })
    expect(monthSummary(removed, '2027-03').fixed).toEqual([])
    expect(balancesAt(removed, '2027-03').get('general')).toBe(750 + 750 + 1000)
  })
  it('spending in a category removed by then is shown, against a budget of nothing', () => {
    const d = withCategories([c('club', 'semi', { amount: 50, archived: true }), c('general', 'bank', { isDefault: true })], [t('2027-01-03', 40, 'club')])
    expect(monthSummary(d, '2027-01').semi).toEqual([expect.objectContaining({ budget: 0, actual: 40, net: -40 })])
    expect(monthSummary(d, '2027-02').semi).toEqual([])
    expect(balancesAt(d, '2027-01').get('general')).toBe(-40)
  })
  it('a category added in March is not in February', () => {
    const d = withCategories([newCategory(c('club', 'fixed', { amount: 50 }), '2027-03'), c('general', 'bank', { isDefault: true })], [t('2026-12-15', 1000, 'pay', 'income')])
    expect(monthSummary(d, '2027-02').fixed).toEqual([])
    expect(monthSummary(d, '2027-03').fixed).toHaveLength(1)
  })
  it('the leftovers go to the bank that was the default then', () => {
    const [a, b] = [c('general', 'bank', { isDefault: true }), c('house', 'bank')]
    const d = withCategories([changeCategory(a, { isDefault: false }, '2027-03'), changeCategory(b, { isDefault: true }, '2027-03')], [t('2026-12-15', 1000, 'pay', 'income'), t('2027-02-15', 1000, 'pay', 'income')])
    const added = (m: MonthKey) => monthSummary(d, m).banks.map((x) => x.allocation)
    expect(added('2027-01')).toEqual([1000, 0])
    expect(added('2027-03')).toEqual([0, 1000])
  })
  it('a goal that is raised later spreads what is still missing over the months left', () => {
    const goal = c('baby', 'goal', { target: 1200, startMonth: '2027-01', endMonth: '2027-12' })
    const raised = changeCategory(goal, { target: 2100 }, '2027-04')
    expect([goalMonthly(raised, '2027-03'), goalMonthly(raised, '2027-04')]).toEqual([100, 200])
    expect(goalExpected(raised, '2027-03')).toBe(300)
    expect(goalExpected(raised, '2027-12')).toBe(2100)
  })
})

describe('moving money between banks', () => {
  const d = data([t('2026-12-15', 5000, 'pay', 'income'), t('2027-01-09', 120, 'vacation')])
  const move = (date: string, amount: number, from: string, to: string) => ({ id: `${date}${from}${to}`, date, amount, from, to })
  const before = balancesAt(d, '2027-01')

  it('takes it out of one and puts it in the other, and nothing else changes', () => {
    const moved = { ...d, moves: [move('2027-01-20', 200, 'general', 'vacation'), move('2027-01-21', 50.5, 'vacation', 'baby')] }
    const after = balancesAt(moved, '2027-01')
    expect(after.get('general')).toBe(before.get('general')! - 200)
    expect(after.get('vacation')).toBe(before.get('vacation')! + 149.5)
    expect(after.get('baby')).toBe(before.get('baby')! + 50.5)
    expect(after.get('invest')).toBe(before.get('invest'))
    const s = monthSummary(moved, '2027-01')
    expect(s.banks.map((b) => [b.category.id, b.moved])).toEqual([['vacation', 149.5], ['invest', 0], ['general', -200]])
    // It isn't spending, and the plan for the goal stays the same.
    expect(s.banks[0].spent).toBe(120)
    expect(s.goals[0]).toMatchObject({ monthly: 100, moved: 50.5, change: 150.5 })
    expect(s.leftover).toBe(monthSummary(d, '2027-01').leftover)
  })

  it('counts in the month it happened, also when nothing else did', () => {
    const moved = { ...d, moves: [move('2027-05-02', 30, 'general', 'vacation')] }
    expect(balancesAt(moved, '2027-04')).toEqual(balancesAt(d, '2027-04'))
    expect(balancesAt(moved, '2027-05').get('vacation')).toBe(before.get('vacation')! + 30)
  })

  it('a removed bank that was emptied is still in the month that happened', () => {
    const gone = { ...d, categories: d.categories.map((x) => (x.id === 'vacation' ? changeCategory(x, { archived: true }, '2027-02') : x)) }
    const left = balancesAt(gone, '2027-02').get('vacation')!
    const moved = { ...gone, moves: [move('2027-02-03', left, 'vacation', 'general')] }
    expect(balancesAt(moved, '2027-02').get('vacation')).toBe(0)
    expect(monthSummary({ ...moved, txns: [...d.txns, t('2027-01-15', 5000, 'pay', 'income')] }, '2027-02').banks.map((b) => b.category.id)).toContain('vacation')
  })

  it("a bank's months add up to what it holds", () => {
    const moved = { ...d, moves: [move('2027-01-20', 200, 'general', 'vacation'), move('2027-05-02', 30, 'general', 'vacation')] }
    const months = bankHistory(books(moved), 'vacation', '2027-06')
    expect(months.map((m) => [m.month, m.added, m.spent, m.moved, m.balance])).toEqual([
      ['2027-01', 950, 120, 200, 1030],
      ['2027-02', 0, 0, 0, 1030],
      ['2027-05', 0, 0, 30, 1060],
    ])
    expect(months.at(-1)!.balance).toBe(balancesAt(moved, '2027-06').get('vacation'))
  })
})
