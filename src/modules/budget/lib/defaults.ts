import type { BudgetData, Category } from './model'
import { newId } from './id'

const cat = (name: string, kind: Category['kind'], extra: Partial<Category> = {}): Category => ({
  id: newId(),
  name,
  kind,
  ...extra,
})

/** A starting setup with the family's category names and no amounts. Everything is editable in Setup. */
export function defaultData(): BudgetData {
  return {
    version: 1,
    settings: { startMonth: '2027-01', members: [] },
    categories: [
      ...['Mortgage', 'Internet', 'Insurance', 'Loans', 'Subscriptions'].map((n) => cat(n, 'fixed', { amount: 0 })),
      ...['Electric', 'Gas', 'Water', 'Fuel', 'Groceries', 'Social', 'Appearance'].map((n) =>
        cat(n, 'semi', { amount: 0 }),
      ),
      cat('Tithing', 'semi', { percentOfIncome: 10 }),
      ...['House', 'Health', 'Vacation', 'Car', 'Gifts', 'Dog', 'Baby'].map((n) =>
        cat(n, 'bank', { sharePct: 0, needsCash: true }),
      ),
      cat('Investments', 'bank', { sharePct: 0 }),
      cat('General', 'bank', { isDefault: true, needsCash: true }),
      cat('Paycheck', 'income'),
      cat('Commission', 'income'),
      cat('Other', 'income'),
    ],
    accounts: [
      { id: newId(), name: 'Checking', kind: 'cash' },
      { id: newId(), name: 'Savings', kind: 'cash' },
      { id: newId(), name: 'Cash / Venmo', kind: 'cash' },
      { id: newId(), name: 'Stocks', kind: 'invested' },
      { id: newId(), name: 'Retirement', kind: 'retirement' },
    ],
    txns: [],
    closes: [],
    rules: [],
  }
}
