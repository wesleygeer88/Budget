import type { ReactNode, Ref } from 'react'
import type { Category, CategoryKind, TxnKind } from '../lib/model'
import { useBudget } from '../lib/store'
import { money } from '../lib/format'

export const KIND_LABEL: Record<CategoryKind, string> = {
  fixed: 'Fixed bills',
  semi: 'Everyday spending',
  bank: 'Savings banks',
  goal: 'Savings goals',
  income: 'Income',
}

const EXPENSE_KINDS: CategoryKind[] = ['semi', 'bank', 'fixed', 'goal']

/** Category picker grouped by kind. Shows income sources for income, everything else for expenses. */
export function CategorySelect({
  value,
  onChange,
  kind = 'expense',
  allowEmpty = true,
  className,
  label = 'Category',
}: {
  value?: string
  onChange: (id: string) => void
  kind?: TxnKind
  allowEmpty?: boolean
  className?: string
  label?: string
}) {
  const { data } = useBudget()
  const kinds: CategoryKind[] = kind === 'income' ? ['income'] : EXPENSE_KINDS
  const groups = kinds.map((k) => ({
    k,
    // A removed category is only offered where it's already used.
    cats: data.categories.filter((c) => c.kind === k && (!c.archived || c.id === value)).sort((a, b) => a.name.localeCompare(b.name)),
  }))
  return (
    <select
      aria-label={label}
      className={`${className ?? ''} ${!value ? 'needs' : ''}`}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value)}
    >
      {allowEmpty && <option value="">Choose category…</option>}
      {groups.map((g) => (
        <optgroup key={g.k} label={KIND_LABEL[g.k]}>
          {g.cats.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
              {c.archived ? ' (removed)' : ''}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  )
}

export function Card({
  title,
  action,
  children,
  className,
  ref,
}: {
  title?: ReactNode
  action?: ReactNode
  children: ReactNode
  className?: string
  ref?: Ref<HTMLElement>
}) {
  return (
    <section ref={ref} className={`card ${className ?? ''}`}>
      {(title || action) && (
        <header className="card-head">
          {title && <h2>{title}</h2>}
          {action}
        </header>
      )}
      {children}
    </section>
  )
}

export function Stat({ label, value, tone, hint }: { label: string; value: number; tone?: 'good' | 'bad' | 'neutral'; hint?: string }) {
  return (
    <div className={`stat ${tone ?? ''}`}>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{money(value)}</div>
      {hint && <div className="stat-hint">{hint}</div>}
    </div>
  )
}

/** Horizontal bar: how much of `total` is used. Turns red past 100%. */
export function Meter({ used, total }: { used: number; total: number }) {
  const pct = total > 0 ? (used / total) * 100 : used > 0 ? 100 : 0
  return (
    <div className="meter" aria-hidden>
      <div className={`meter-fill ${pct > 100 ? 'over' : pct > 85 ? 'warn' : ''}`} style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
    </div>
  )
}

export function Signed({ value }: { value: number }) {
  return <span className={value < 0 ? 'neg' : value > 0 ? 'pos' : ''}>{money(value)}</span>
}

export function catName(cats: Category[], id?: string) {
  return cats.find((c) => c.id === id)?.name ?? 'Uncategorized'
}
