import { money } from '../lib/format'
import type { TxnKind } from '../lib/model'
import { divide, typedAmount, type Part } from '../lib/split'
import { CategorySelect } from './ui'

/** One purchase over several categories: a line per category. The last amount is whatever is left, until you type one. */
export function SplitParts({ kind, total, parts, onChange, onStop }: { kind: TxnKind; total: number | null; parts: Part[]; onChange(parts: Part[]): void; onStop(): void }) {
  const { amounts, left } = divide(parts, total)
  const set = (i: number, patch: Partial<Part>) => onChange(parts.map((p, j) => (j === i ? { ...p, ...patch } : p)))
  /** What the last line was going to get is now typed there, and the new line gets what's left after that. */
  const add = () => onChange([...parts.map((p, i) => (p.amount || amounts[i] === undefined ? p : { ...p, amount: typedAmount(amounts[i]) })), { categoryId: '', amount: '' }])
  const remove = (i: number) => onChange(parts.filter((_, j) => j !== i).map((p, j, all) => (j === all.length - 1 ? { ...p, amount: '' } : p)))
  const over = total !== null && left !== 0 && left > 0 !== total > 0

  return (
    <div className="split-parts" role="group" aria-label="Split over categories">
      {parts.map((p, i) => {
        const auto = !p.amount && amounts[i] !== undefined
        return (
          <div className="split-part" key={i}>
            <CategorySelect kind={kind} label={`Category ${i + 1}`} value={p.categoryId} onChange={(categoryId) => set(i, { categoryId })} />
            <input
              inputMode="decimal"
              aria-label={`Amount ${i + 1}`}
              placeholder="$0.00"
              className={auto ? 'auto' : ''}
              value={auto ? typedAmount(amounts[i]!) : p.amount}
              onChange={(e) => set(i, { amount: e.target.value.replace(/[^0-9.,-]/g, '') })}
            />
            {parts.length > 2 && (
              <button type="button" className="icon" aria-label={`Remove line ${i + 1}`} onClick={() => remove(i)}>
                ×
              </button>
            )}
          </div>
        )
      })}
      <div className="split-foot">
        <button type="button" className="link" onClick={add}>
          + Another category
        </button>
        <button type="button" className="link" onClick={onStop}>
          Don't split
        </button>
        {total !== null && left !== 0 && (
          <span className={over ? 'neg' : 'muted'} role="status">
            {over ? `${money(Math.abs(left))} too much` : `${money(Math.abs(left))} left to divide`}
          </span>
        )}
      </div>
    </div>
  )
}
