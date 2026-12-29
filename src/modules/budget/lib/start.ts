import { at, prevMonth, reconcile, type Reconciliation } from './calc'
import { newId } from './id'
import type { Category, Ledger, MonthClose, MonthKey, Txn } from './model'

/**
 * Where a budget starts from: the accounts are saved as the month-end close of the month before it starts, that month's
 * pay as its income, and what each bank and goal begins with as its starting balance.
 */
export const beforeStart = (data: Pick<Ledger, 'settings'>): MonthKey => prevMonth(data.settings.startMonth)

const holdsMoney = (c: Category) => c.kind === 'bank' || c.kind === 'goal'

/** The banks and goals there are when the budget starts. */
export const startBanks = (data: Ledger): Category[] => data.categories.filter((c) => holdsMoney(c) && !at(c, data.settings.startMonth).archived)

/** Has it been said where the money is and which bank it's for? */
export const startKnown = (data: Ledger): boolean =>
  data.closes.some((c) => c.month === beforeStart(data)) && data.categories.some((c) => holdsMoney(c) && c.openingBalance != null)

/** A budget with spending in two of its months is on its way: it isn't asked any more where it started. */
export const underWay = (data: Ledger): boolean =>
  new Set(data.totals.filter((t) => t.kind === 'expense' && t.month >= data.settings.startMonth).map((t) => t.month)).size > 1

/** The month-end check on the day before the budget starts, if the banks began with these amounts. */
export function startCheck(data: Ledger, close: MonthClose, openings: Map<string, number>): Reconciliation {
  const categories = data.categories.map((c) => (openings.has(c.id) ? { ...c, openingBalance: openings.get(c.id) } : c))
  return reconcile({ ...data, categories }, close)
}

/** What to add, change and delete so each kind of income came to the amount typed. Kinds with several payments are left alone. */
export function payChanges(income: Txn[], typed: Map<string, number>, month: MonthKey, names: Map<string, string>) {
  const add: Txn[] = []
  const change: [Txn, Txn][] = []
  const remove: Txn[] = []
  const [y, m] = month.split('-').map(Number)
  const date = `${month}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`
  for (const [categoryId, amount] of typed) {
    const there = income.filter((t) => t.kind === 'income' && t.categoryId === categoryId)
    if (there.length > 1) continue
    const [t] = there
    if (!t && amount) add.push({ id: newId(), date, amount, description: names.get(categoryId) ?? 'Pay', kind: 'income', categoryId, source: 'manual' })
    else if (t && !amount) remove.push(t)
    else if (t && t.amount !== amount) change.push([t, { ...t, amount }])
  }
  return { add, change, remove }
}
