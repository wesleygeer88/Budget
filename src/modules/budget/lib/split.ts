import { newId } from './id'
import type { Txn } from './model'
import { parseAmount } from './utilities'

/**
 * One purchase over several categories is saved as one transaction per category, tied together by their batchId.
 * That way every figure keeps counting plain transactions.
 */
const PREFIX = 'split-'
export const newSplitId = () => PREFIX + newId()
export const isPart = (t: Pick<Txn, 'batchId'>) => !!t.batchId?.startsWith(PREFIX)

/** Split purchases put back together, the way a receipt or a bank statement shows them. */
export function wholePurchases(txns: Txn[]): Txn[] {
  const whole = new Map<string, Txn>()
  for (const t of txns) {
    if (!isPart(t)) continue
    const w = whole.get(t.batchId!)
    whole.set(t.batchId!, w ? { ...w, amount: Math.round((w.amount + t.amount) * 100) / 100 } : { ...t, categoryId: undefined })
  }
  return [...whole.values()]
}

/** One line while splitting. An empty amount on the last line means: whatever is left. */
export interface Part {
  categoryId: string
  amount: string
}

const cents = (n: number) => Math.round(n * 100)
/** 30 → "30", 30.5 → "30.50" */
export const typedAmount = (n: number) => String(n).replace(/\.\d$/, '$&0')

/** What each line comes to (undefined: not known yet) and what's left of the total to divide, or too much (below zero). */
export function divide(parts: Part[], total: number | null): { amounts: (number | undefined)[]; left: number; ok: boolean } {
  const amounts = parts.map((p) => parseAmount(p.amount) ?? undefined)
  const last = parts.length - 1
  if (total === null) return { amounts, left: 0, ok: false }
  const sum = () => amounts.reduce<number>((s, a) => s + cents(a ?? 0), 0)
  let left = cents(total) - sum()
  if (!parts[last].amount && amounts.slice(0, last).every((a) => a !== undefined) && left !== 0 && left > 0 === total > 0) {
    amounts[last] = left / 100
    left = 0
  }
  return { amounts, left: left / 100, ok: left === 0 && amounts.every((a) => a !== undefined) }
}
