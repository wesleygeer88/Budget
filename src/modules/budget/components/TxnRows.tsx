import { money, shortDate } from '../lib/format'
import type { Move, Txn } from '../lib/model'
import { isPart } from '../lib/split'
import { useBudget } from '../lib/store'
import { CategorySelect, catName } from './ui'

/** A transaction in a list: press its name to change it, pick its category, or × to delete it. */
export function TxnRow({ txn: t, onEdit, onCategory, onDelete }: { txn: Txn; onEdit(t: Txn): void; onCategory(t: Txn, categoryId: string): void; onDelete(t: Txn): void }) {
  return (
    <li className={t.kind === 'income' ? 'income' : ''}>
      <span className="t-date">{shortDate(t.date)}</span>
      <button type="button" className="t-desc" title="Edit" onClick={() => onEdit(t)}>
        {t.description || 'No description'}
        {isPart(t) && (
          <span className="tag" title="Part of one purchase, split over categories">
            split
          </span>
        )}
        {t.who && <span className="muted"> · {t.who}</span>}
      </button>
      <span className="t-amt">
        {t.kind === 'income' ? '+' : ''}
        {money(t.amount)}
      </span>
      <CategorySelect kind={t.kind} value={t.categoryId} onChange={(id) => id && onCategory(t, id)} />
      <button className="icon" aria-label="Delete" onClick={() => onDelete(t)}>
        ×
      </button>
    </li>
  )
}

/** Money moved between two banks, in the same list. `bank`: seen from that bank, so in or out of it. */
export function MoveRow({ move: m, bank, onEdit }: { move: Move; bank?: string; onEdit(m: Move): void }) {
  const { data, deleteMove } = useBudget()
  const [from, to] = [catName(data.categories, m.from), catName(data.categories, m.to)]
  return (
    <li className="move">
      <span className="t-date">{shortDate(m.date)}</span>
      <button type="button" className="t-desc" title="Edit" onClick={() => onEdit(m)}>
        {bank === m.from ? `To ${to}` : bank === m.to ? `From ${from}` : `${from} to ${to}`}
        {(m.note || m.who) && <span className="muted"> · {[m.note, m.who].filter(Boolean).join(' · ')}</span>}
      </button>
      <span className={`t-amt ${bank === m.from ? 'neg' : bank === m.to ? 'pos' : ''}`}>
        {bank === m.from ? '−' : bank === m.to ? '+' : ''}
        {money(m.amount)}
      </span>
      <span className="t-kind">Money moved</span>
      <button className="icon" aria-label="Delete" onClick={() => deleteMove(m)}>
        ×
      </button>
    </li>
  )
}
