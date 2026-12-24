import { useId, useMemo, useState } from 'react'
import { DateInput } from '../../../core/DateInput'
import { Dialog } from '../../../core/Dialog'
import { at, balancesAt, currentMonth, monthOf } from '../lib/calc'
import { money, today } from '../lib/format'
import { newId } from '../lib/id'
import type { Category, Move } from '../lib/model'
import { typedAmount } from '../lib/split'
import { useBudget } from '../lib/store'
import { parseAmount } from '../lib/utilities'
import { defaultWho } from '../lib/who'
import { KIND_LABEL, Signed } from './ui'

/** Move money from one savings bank (or goal) to another, or change such a move. */
export function MoveDialog({
  move,
  from: firstFrom = '',
  to: firstTo = '',
  amount: firstAmount,
  leaving,
  defaultDate,
  onClose,
  onRemove,
}: {
  move?: Move
  from?: string
  to?: string
  amount?: number
  /** A bank that is being removed, the way it will be then: what it holds goes somewhere else first. */
  leaving?: Category
  defaultDate?: string
  onClose(): void
  /** With `leaving`: take the bank away now. */
  onRemove?(): void
}) {
  const { data, saveMove, deleteMove } = useBudget()
  const [from, setFrom] = useState(move?.from ?? firstFrom)
  const [to, setTo] = useState(move?.to ?? firstTo)
  const [amount, setAmount] = useState(move ? typedAmount(move.amount) : firstAmount ? typedAmount(firstAmount) : '')
  const [date, setDate] = useState(move?.date ?? defaultDate ?? today())
  const [note, setNote] = useState(move?.note ?? '')
  const [changed, setChanged] = useState(false)
  const field = useId()
  const edit =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v)
      setChanged(true)
    }

  const value = parseAmount(amount)
  const start = `${data.settings.startMonth}-01`
  const month = monthOf(date || today())
  // What they hold now (or by the date of the move, if that's later), without this move.
  const asOf = month > currentMonth() ? month : currentMonth()
  const holds = useMemo(() => {
    const categories = data.categories.map((c) => (c.id === leaving?.id ? leaving : c))
    return balancesAt({ ...data, categories, moves: data.moves.filter((m) => m.id !== move?.id) }, asOf)
  }, [data, move, leaving, asOf])
  const banks = data.categories.filter((c) => (c.kind === 'bank' || c.kind === 'goal') && (!at(c, asOf).archived || c.id === move?.from || c.id === move?.to || c.id === leaving?.id))
  const valid = value !== null && value > 0 && !!from && !!to && from !== to && date >= start

  const save = () => {
    if (!valid) return
    if (!move || changed) saveMove({ ...(move ?? { id: newId(), who: defaultWho(data) || undefined }), date, amount: value, from, to, note: note.trim() || undefined })
    onRemove?.()
    onClose()
  }
  /** One end of the move: which bank, and what that leaves it with. */
  const end = (label: string, id: string, set: (id: string) => void, other: string, change: number) => {
    const has = holds.get(id) ?? 0
    return (
      <div className="stacked-field">
        <label htmlFor={`${field}${label}`}>{label}</label>
        <select id={`${field}${label}`} aria-describedby={`${field}${label}-holds`} value={id} onChange={(e) => edit(set)(e.target.value)} disabled={leaving?.id === id}>
          <option value="">Choose…</option>
          {(['bank', 'goal'] as const).map((k) => {
            const list = banks.filter((c) => c.kind === k && c.id !== other)
            return (
              list.length > 0 && (
                <optgroup key={k} label={KIND_LABEL[k]}>
                  {list.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </optgroup>
              )
            )
          })}
        </select>
        <span id={`${field}${label}-holds`} className="holds">
          {id && money(has)}
          {id && !!change && (
            <>
              {' → '}
              <Signed value={Math.round((has + change) * 100) / 100} />
            </>
          )}
        </span>
      </div>
    )
  }

  return (
    <Dialog title={leaving ? `Remove ${leaving.name}` : 'Move money'} onClose={onClose} onSubmit={save} dirty={changed && !leaving}>
      {leaving && (
        <p className="ask-text">
          {(holds.get(leaving.id) ?? 0) > 0
            ? `${leaving.name} still holds ${money(holds.get(leaving.id) ?? 0)}. Move that to another bank first, or it stops counting anywhere.`
            : `${leaving.name} is ${money(-(holds.get(leaving.id) ?? 0))} below zero. Fill that from another bank first, or it stops counting anywhere.`}
        </p>
      )}
      <div className="row2">
        {end('From', from, setFrom, to, -(value ?? 0))}
        {end('To', to, setTo, from, value ?? 0)}
      </div>
      <div className="row2">
        <label className="stacked-field">
          Amount
          <input inputMode="decimal" placeholder="$0.00" value={amount} onChange={(e) => edit(setAmount)(e.target.value.replace(/[^0-9.,]/g, ''))} />
        </label>
        <label className="stacked-field">
          Date
          <DateInput min={start} value={date} onChange={edit(setDate)} />
        </label>
      </div>
      <input aria-label="Note" placeholder="Note, if you like" value={note} onChange={(e) => edit(setNote)(e.target.value)} />
      {date && date < start && <p className="hint">Bank balances count from the month the budget starts, so choose a later date.</p>}
      <div className="ask-foot">
        {move && (
          <button
            type="button"
            className="danger push-left"
            onClick={() => {
              deleteMove(move)
              onClose()
            }}
          >
            Delete
          </button>
        )}
        {leaving && (
          <button
            type="button"
            className="danger push-left"
            onClick={() => {
              onRemove?.()
              onClose()
            }}
          >
            Remove without moving
          </button>
        )}
        <button type="button" onClick={onClose}>
          Cancel
        </button>
        <button type="submit" className="primary" disabled={!valid}>
          {move ? 'Save' : leaving ? 'Move and remove' : 'Move'}
        </button>
      </div>
    </Dialog>
  )
}
