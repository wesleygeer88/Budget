import type { Category, Txn } from './model'

/** Text for one cell. A leading =, +, - or @ would make a spreadsheet run it as a formula, so those get a quote in front. */
const cell = (v: string) => {
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

/** Transactions as a file every spreadsheet opens. It starts with a mark that tells Excel how é and emoji are written. */
export function toCsv(txns: Txn[], categories: Category[]): string {
  const names = new Map(categories.map((c) => [c.id, c.name]))
  const rows = txns.map((t) => [t.date, cell(t.description), t.amount.toFixed(2), t.kind === 'income' ? 'Income' : 'Spent', cell(names.get(t.categoryId ?? '') ?? ''), cell(t.who ?? '')].join(','))
  return '\uFEFF' + ['Date,What,Amount,Spent or income,Category,Who', ...rows].join('\r\n') + '\r\n'
}
