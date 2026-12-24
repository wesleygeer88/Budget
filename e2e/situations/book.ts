import { day, month } from '../app'

type Cat = Record<string, unknown> & { id: string }
export interface Txn {
  id: string
  date: string
  amount: number
  description: string
  kind: 'expense' | 'income'
  categoryId?: string
  who?: string
  source: string
  /** Ties the parts of a split purchase together. */
  batchId?: string
}

let n = 0
/** One made-up transaction. */
export const txn = (date: string, amount: number, description: string, categoryId?: string, more: Partial<Txn> = {}): Txn => ({
  id: `made-up-${Date.now().toString(36)}-${++n}`,
  date,
  amount,
  description,
  kind: 'expense',
  source: 'manual',
  ...(categoryId ? { categoryId } : {}),
  ...more,
})
export const pay = (date: string, amount: number) => txn(date, amount, 'Paycheck', 'i-pay', { kind: 'income' })

/**
 * A made-up household budget that started two months ago. $5,000 came in every month.
 * Bills: Mortgage 1,500 and Internet 60. Everyday: Groceries 600, Fuel 200, Electric 120, Tithing 10%.
 * Banks: Vacation gets 50% (full at 3,000), Car 30%, General the rest. All start at zero.
 */
export function book(more: { txns?: Txn[]; categories?: Cat[]; members?: string[]; closes?: unknown[]; rules?: unknown[] } = {}) {
  const base: Cat[] = [
    { id: 'f-home', name: 'Mortgage', kind: 'fixed', amount: 1500 },
    { id: 'f-net', name: 'Internet', kind: 'fixed', amount: 60 },
    { id: 's-gro', name: 'Groceries', kind: 'semi', amount: 600 },
    { id: 's-fuel', name: 'Fuel', kind: 'semi', amount: 200 },
    { id: 's-ele', name: 'Electric', kind: 'semi', amount: 120 },
    { id: 's-tithe', name: 'Tithing', kind: 'semi', percentOfIncome: 10 },
    { id: 'b-vac', name: 'Vacation', kind: 'bank', sharePct: 50, cap: 3000, needsCash: true },
    { id: 'b-car', name: 'Car', kind: 'bank', sharePct: 30, needsCash: true },
    { id: 'b-gen', name: 'General', kind: 'bank', isDefault: true, needsCash: true },
    { id: 'i-pay', name: 'Paycheck', kind: 'income' },
    { id: 'i-oth', name: 'Other income', kind: 'income' },
  ]
  const ids = new Set((more.categories ?? []).map((c) => c.id))
  return {
    version: 1,
    settings: { startMonth: month(-2), members: more.members ?? ['Will', 'Ann'] },
    categories: [...base.filter((c) => !ids.has(c.id)), ...(more.categories ?? [])],
    accounts: [
      { id: 'a-chk', name: 'Checking', kind: 'cash' },
      { id: 'a-sav', name: 'Savings account', kind: 'cash' },
      { id: 'a-inv', name: 'Stocks', kind: 'invested' },
    ],
    txns: [
      pay(`${month(-3)}-15`, 5000),
      pay(`${month(-2)}-15`, 5000),
      pay(`${month(-1)}-15`, 5000),
      txn(`${month(-2)}-08`, 500, 'Corner Market', 's-gro'),
      txn(`${month(-1)}-08`, 580, 'Corner Market', 's-gro'),
      ...(more.txns ?? []),
    ],
    closes: more.closes ?? [],
    rules: more.rules ?? [],
  }
}

/** A day in this month that is never in the future. */
export const thisMonth = () => (day(-1).startsWith(month()) ? day(-1) : day())
