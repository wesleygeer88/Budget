import { useState } from 'react'
import type { TxnKind } from '../lib/model'
import { useBudget } from '../lib/store'
import { newId } from '../lib/id'
import { learnRule, matchRule } from '../lib/rules'
import { today } from '../lib/format'
import { CategorySelect } from './ui'

/** Bottom sheet for adding one transaction fast on a phone. */
export function QuickAdd({ onClose, defaultDate }: { onClose: () => void; defaultDate?: string }) {
  const { data, addTxns } = useBudget()
  const [kind, setKind] = useState<TxnKind>('expense')
  const [amount, setAmount] = useState('')
  const [description, setDescription] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [touchedCategory, setTouchedCategory] = useState(false)
  const [date, setDate] = useState(defaultDate ?? today())
  const [who, setWho] = useState(data.settings.members[0] ?? '')

  const onDescription = (v: string) => {
    setDescription(v)
    if (!touchedCategory) setCategoryId(matchRule(data.rules, v, kind)?.categoryId ?? '')
  }

  const value = Number(amount)
  const valid = amount !== '' && !Number.isNaN(value) && value !== 0 && !!date

  const save = () => {
    if (!valid) return
    addTxns(
      [
        {
          id: newId(),
          date,
          amount: Math.round(value * 100) / 100,
          description: description.trim() || (kind === 'income' ? 'Income' : 'Expense'),
          kind,
          categoryId: categoryId || undefined,
          who: who || undefined,
          source: 'manual',
        },
      ],
      categoryId && description.trim() ? learnRule(data.rules, description, categoryId, kind) : undefined,
    )
    onClose()
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <form
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Add transaction"
        onKeyDown={(e) => e.key === 'Escape' && onClose()}
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <h2 className="sheet-title">Add transaction</h2>
        <div className="seg">
          {(['expense', 'income'] as const).map((k) => (
            <button
              type="button"
              key={k}
              className={kind === k ? 'on' : ''}
              onClick={() => {
                setKind(k)
                setCategoryId('')
                setTouchedCategory(false)
              }}
            >
              {k === 'expense' ? 'Spent' : 'Income'}
            </button>
          ))}
        </div>
        <input
          className="big-amount"
          inputMode="decimal"
          placeholder="$0.00"
          autoFocus
          value={amount}
          onChange={(e) => setAmount(e.target.value.replace(/[^0-9.-]/g, ''))}
        />
        <input placeholder="What was it? (e.g. Costco)" value={description} onChange={(e) => onDescription(e.target.value)} />
        <CategorySelect
          kind={kind}
          value={categoryId}
          onChange={(id) => {
            setCategoryId(id)
            setTouchedCategory(true)
          }}
        />
        <div className="row2">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          {data.settings.members.length > 0 && (
            <select value={who} onChange={(e) => setWho(e.target.value)}>
              {data.settings.members.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          )}
        </div>
        {kind === 'expense' && <p className="hint">Refund? Enter a negative amount.</p>}
        <div className="row2">
          <button type="button" className="ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="primary" disabled={!valid}>
            Add
          </button>
        </div>
      </form>
    </div>
  )
}
