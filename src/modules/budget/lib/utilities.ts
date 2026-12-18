import type { Category, ISODate, Txn } from './model'
import { newId } from './id'

/** Everyday spending lines that get a Log button on the Month page, matched by name (any capitalization). */
export const UTILITY_NAMES = ['Electric', 'Gas', 'Water']

export const isUtility = (c: Pick<Category, 'name' | 'kind'>): boolean =>
  c.kind === 'semi' && UTILITY_NAMES.some((n) => n.toLowerCase() === c.name.trim().toLowerCase())

/** A typed amount ("84.12", "$1,084.50", "-10") in dollars, rounded to cents; null if it isn't a usable number. */
export function parseAmount(input: string): number | null {
  const s = input.replace(/[$,\s]/g, '')
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(s)) return null
  const value = Math.round(Number(s) * 100) / 100
  return Number.isFinite(value) && value !== 0 ? value : null
}

/** The spending line that Log saves: "Electric bill", in that category, on the given day. */
export function utilityLogTxn(category: Pick<Category, 'id' | 'name'>, amount: number, date: ISODate): Txn {
  return {
    id: newId(),
    date,
    amount,
    description: `${category.name.trim()} bill`,
    kind: 'expense',
    categoryId: category.id,
    source: 'manual',
  }
}
