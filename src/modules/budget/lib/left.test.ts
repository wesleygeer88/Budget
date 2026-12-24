import { describe, expect, it } from 'vitest'
import { leftAfter } from './left'
import type { Ledger, Txn } from './model'

const data: Ledger = {
  settings: { startMonth: '2027-01', members: [] },
  categories: [
    { id: 'gro', name: 'Groceries', kind: 'semi', amount: 600 },
    { id: 'odd', name: 'Odds and ends', kind: 'semi', amount: 0 },
    { id: 'net', name: 'Internet', kind: 'fixed', amount: 60 },
    { id: 'gen', name: 'General', kind: 'bank', isDefault: true, sharePct: 0, openingBalance: 2000 },
    { id: 'vac', name: 'Vacation', kind: 'bank', openingBalance: 300 },
    { id: 'pay', name: 'Paycheck', kind: 'income' },
  ],
  accounts: [],
  closes: [],
  rules: [],
  moves: [],
  legacyYears: [],
  me: null,
  totals: [{ month: '2027-01', kind: 'expense', categoryId: 'gro', total: 500, count: 6 }],
}
const spent = (categoryId: string | undefined, amount: number, more: Partial<Txn> = {}): Txn => ({ id: 'x', date: '2027-01-10', amount, description: '', kind: 'expense', source: 'manual', categoryId, ...more })

describe('what is left after a purchase', () => {
  it('counts it, for everyday spending and for banks', () => {
    expect(leftAfter(data, [spent('gro', 84.37)])).toBe('Groceries: $15.63 left')
    expect(leftAfter(data, [spent('gro', 100)])).toBe('Groceries: $0.00 left')
    expect(leftAfter(data, [spent('gro', 120)])).toBe('Groceries: $20.00 over')
    expect(leftAfter(data, [spent('vac', 50)])).toBe('Vacation: $250.00 left')
  })
  it('names each part of a split once', () => {
    expect(leftAfter(data, [spent('gro', 50), spent('vac', 20), spent('gro', 10)])).toBe('Groceries: $40.00 left · Vacation: $280.00 left')
  })
  it('says nothing for bills, no budget, no category, income, or before the budget began', () => {
    for (const t of [spent('net', 60), spent('odd', 5), spent(undefined, 5), spent('pay', 5, { kind: 'income' }), spent('vac', 5, { date: '2026-12-01' })]) expect(leftAfter(data, [t])).toBe('')
  })
})
