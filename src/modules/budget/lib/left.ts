import { addToTotals, balancesAt, monthOf, monthSummary } from './calc'
import { money } from './format'
import type { Ledger, Txn } from './model'

/** What's left where something was just spent, once it's counted: "Groceries: $515.63 left". Empty when there's nothing to say. */
export function leftAfter(data: Ledger, added: Txn[]): string {
  const books = { ...data, totals: addToTotals(data.totals, added) }
  const month = monthOf(added[0].date)
  const { semi } = monthSummary(books, month)
  const banks = balancesAt(books, month)
  return [...new Set(added.map((t) => t.categoryId))]
    .flatMap((id) => {
      const c = data.categories.find((x) => x.id === id)
      const line = semi.find((l) => l.category.id === id)
      const left = line?.budget ? line.net : id && month >= data.settings.startMonth ? banks.get(id) : undefined
      return c && left !== undefined ? [`${c.name}: ${left < 0 ? `${money(-left)} over` : `${money(left)} left`}`] : []
    })
    .join(' · ')
}
