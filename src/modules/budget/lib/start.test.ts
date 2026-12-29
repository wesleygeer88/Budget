import { describe, expect, it } from 'vitest'
import type { Ledger, MonthClose, Txn } from './model'
import { beforeStart, payChanges, startBanks, startCheck, startKnown, underWay } from './start'

const data: Ledger = {
  settings: { startMonth: '2027-01', members: [] },
  categories: [
    { id: 'gen', name: 'General', kind: 'bank', isDefault: true, needsCash: true },
    { id: 'inv', name: 'Investments', kind: 'bank' },
    { id: 'old', name: 'Old', kind: 'bank', archived: true },
    { id: 'car', name: 'New car', kind: 'goal' },
    { id: 'pay', name: 'Paycheck', kind: 'income' },
  ],
  accounts: [
    { id: 'chk', name: 'Checking', kind: 'cash' },
    { id: 'stk', name: 'Stocks', kind: 'invested' },
    { id: 'ira', name: 'Retirement', kind: 'retirement' },
  ],
  closes: [],
  rules: [],
  moves: [],
  legacyYears: [],
  me: null,
  totals: [{ month: '2026-12', kind: 'income', categoryId: 'pay', total: 4000, count: 2 }],
}
const close: MonthClose = { month: '2026-12', closedAt: '', balances: { chk: 7000, stk: 2000, ira: 50000 }, cardsOwed: 500 }

describe('where a budget starts', () => {
  it("leaves the banks what's over after the cards and the pay of the month before, without retirement", () => {
    expect(beforeStart(data)).toBe('2026-12')
    expect(startCheck(data, close, new Map()).totalShortOver).toBe(4500)
    const all = startCheck(data, close, new Map([['gen', 2500], ['inv', 1500], ['car', 500]]))
    expect([all.totalShortOver, all.cashShortOver]).toEqual([0, 0])
    expect(startCheck(data, close, new Map([['gen', 3000], ['inv', 1500]])).cashShortOver).toBe(-500)
  })
  it('asks about the banks and goals there are, not removed ones', () => {
    expect(startBanks(data).map((c) => c.id)).toEqual(['gen', 'inv', 'car'])
  })
  it('is known with the accounts and the banks saved, also when a bank starts at zero', () => {
    expect(startKnown(data)).toBe(false)
    expect(startKnown({ ...data, closes: [close] })).toBe(false)
    const done = { ...data, closes: [close], categories: data.categories.map((c) => (c.id === 'gen' ? { ...c, openingBalance: 0 } : c)) }
    expect(startKnown(done)).toBe(true)
  })
  it('a budget is under way with spending in two of its own months', () => {
    const spent = (...months: string[]) => ({ ...data, totals: months.map((month) => ({ month, kind: 'expense' as const, total: 5, count: 1 })) })
    expect(underWay(spent('2026-11', '2026-12', '2027-01'))).toBe(false)
    expect(underWay(spent('2027-01', '2027-02'))).toBe(true)
  })
})

describe('the pay of the month before', () => {
  const t = (id: string, categoryId: string, amount: number): Txn => ({ id, date: '2026-12-15', amount, description: '', kind: 'income', categoryId, source: 'manual' })
  const names = new Map([['a', 'Pay A'], ['b', 'Pay B']])
  it('adds, corrects and takes away one payment per kind of income', () => {
    const { add } = payChanges([], new Map([['a', 100], ['b', 0]]), '2026-12', names)
    expect(add).toHaveLength(1)
    expect(add[0]).toMatchObject({ date: '2026-12-31', amount: 100, description: 'Pay A', kind: 'income', categoryId: 'a' })
    const there = [t('1', 'a', 100), t('2', 'b', 50)]
    expect(payChanges(there, new Map([['a', 120], ['b', 0]]), '2026-12', names)).toEqual({ add: [], change: [[there[0], { ...there[0], amount: 120 }]], remove: [there[1]] })
    expect(payChanges(there, new Map([['a', 100], ['b', 50]]), '2026-12', names)).toEqual({ add: [], change: [], remove: [] })
  })
  it('leaves several payments of one kind alone', () => {
    expect(payChanges([t('1', 'a', 100), t('2', 'a', 100)], new Map([['a', 5]]), '2026-12', names)).toEqual({ add: [], change: [], remove: [] })
  })
})
