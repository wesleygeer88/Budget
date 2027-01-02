import type { Category, ISODate, Txn } from './model'
import { newId } from './id'
import { calculate } from './sums'

/** Everyday spending lines that get a Log button on the Month page, matched by name (any capitalization). */
export const UTILITY_NAMES = ['Electric', 'Gas', 'Water']

export const isUtility = (c: Pick<Category, 'name' | 'kind'>): boolean =>
  c.kind === 'semi' && UTILITY_NAMES.some((n) => n.toLowerCase() === c.name.trim().toLowerCase())

/** A typed number ("84.12", "$1,084.50", "-10", "0") or sum ("=133+234"), rounded to cents; null if it isn't one. */
export function parseNumber(input: string): number | null {
  const value = calculate(input)
  return value === null ? null : Math.round(value * 100) / 100
}

/** A typed amount of money; null if it isn't a number, or nothing. */
export const parseAmount = (input: string): number | null => parseNumber(input) || null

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
