import { useEffect, useRef, useState } from 'react'
import { DateInput } from '../../../core/DateInput'
import { addDays } from '../../../core/days'
import { Dialog } from '../../../core/Dialog'
import { useSuggestions } from '../../../core/suggest'
import type { Txn, TxnKind } from '../lib/model'
import { useBudget } from '../lib/store'
import { newId } from '../lib/id'
import { learnRule, matchRule } from '../lib/rules'
import { divide, isPart, newSplitId, sumOf, toParts, typedAmount, wholePurchases, type Part } from '../lib/split'
import { shortDate, today } from '../lib/format'
import { parseAmount } from '../lib/utilities'
import { defaultWho, rememberWho } from '../lib/who'
import { SplitParts } from './SplitParts'
import { CategorySelect, catName } from './ui'

/** What's already there around a day, to notice when someone added the same purchase before. */
function useAround(day: string, on: boolean): Txn[] {
  const { fetchTxns } = useBudget()
  const [found, setFound] = useState<Txn[]>([])
  const fetch = useRef(fetchTxns)
  fetch.current = fetchTxns
  useEffect(() => {
    if (!on || !day) return
    let old = false
    fetch.current(addDays(day, -3), addDays(day, 3)).then(
      (l) => !old && setFound([...l, ...wholePurchases(l)]),
      () => {}, // Not being able to look is no reason to stop.
    )
    return () => {
      old = true
    }
  }, [day, on])
  return found
}

/** What was typed before that fits what's being typed now, a moment after it's typed. */
function useNames(typed: string, kind: TxnKind) {
  const { namesLike } = useBudget()
  const [names, setNames] = useState<{ name: string; categoryId: string | null }[]>([])
  const look = useRef(namesLike)
  look.current = namesLike
  useEffect(() => {
    if (typed.length < 2) return setNames([])
    let old = false
    const timer = setTimeout(() => look.current(typed, kind).then((l) => !old && setNames(l), () => {}), 150)
    return () => {
      old = true
      clearTimeout(timer)
    }
  }, [typed, kind])
  return names
}

/**
 * The purchase a transaction belongs to: itself, or all parts of a split one. Null while the server is asked; what's
 * loaded for the month already shows at once.
 */
function useWhole(txn: Txn | undefined): Txn[] | null {
  const { months, fetchParts } = useBudget()
  const batchId = txn && isPart(txn) ? txn.batchId : undefined
  const [whole, setWhole] = useState<Txn[] | null>(() => {
    if (!batchId) return txn ? [txn] : []
    const known = Object.values(months).flat().filter((t) => t.batchId === batchId)
    return known.length ? known : null
  })
  const fetch = useRef(fetchParts)
  fetch.current = fetchParts
  useEffect(() => {
    if (!batchId) return
    let old = false
    fetch.current(batchId).then(
      (parts) => !old && parts.length && setWhole(parts),
      () => !old && setWhole((w) => w ?? [txn!]),
    )
    return () => {
      old = true
    }
  }, [batchId]) // eslint-disable-line react-hooks/exhaustive-deps
  return whole
}

interface Props {
  txn?: Txn
  defaultKind?: TxnKind
  defaultDate?: string
  onClose: () => void
  /** Called with what was saved (one for each part of a split) and what that was before, before closing. */
  onSaved?: (saved: Txn[], before: Txn[]) => void
}

/** Add a transaction, or change one (`txn`); either can be split over categories. A sheet from the bottom on phones. */
export function TxnDialog(p: Props) {
  const whole = useWhole(p.txn)
  return whole && <TxnForm key={whole.map((t) => [t.id, t.amount, t.categoryId]).join()} {...p} whole={whole} />
}

function TxnForm({ txn, whole, defaultKind = 'expense', defaultDate, onClose, onSaved }: Props & { whole: Txn[] }) {
  const { data, addTxns, editTxns, deleteTxns } = useBudget()
  const wasSplit = whole.length > 1
  const total = sumOf(whole)
  const [kind, setKind] = useState<TxnKind>(txn?.kind ?? defaultKind)
  const [amount, setAmount] = useState(txn ? typedAmount(total) : '')
  const [description, setDescription] = useState(txn?.description ?? '')
  const [categoryId, setCategoryId] = useState(txn?.categoryId ?? '')
  // Until a category is picked by hand, it follows what was learned for the description.
  const [picked, setPicked] = useState(!!txn)
  const [date, setDate] = useState(txn?.date ?? defaultDate ?? today())
  const [who, setWho] = useState(() => (txn ? (txn.who ?? '') : defaultWho(data)))
  /** One line per category while it's being split; null for one category. */
  const [parts, setParts] = useState<Part[] | null>(() => (wasSplit ? toParts(whole, total) : null))
  const [changed, setChanged] = useState(false)

  const edit =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v)
      setChanged(true)
    }
  /** What's being typed, until one of the suggestions is picked. */
  const [typed, setTyped] = useState('')
  const onDescription = edit((v: string) => {
    setDescription(v)
    setTyped(v.trim())
    if (!picked) setCategoryId(matchRule(data.rules, v, kind)?.categoryId ?? '')
  })
  const names = useNames(typed, kind)
  const suggestions = useSuggestions(
    names
      .filter((n) => typed && n.name !== typed)
      .map((n) => {
        const learned = matchRule(data.rules, n.name, kind)?.categoryId ?? n.categoryId ?? ''
        const known = data.categories.some((c) => c.id === learned && !c.archived) ? learned : ''
        return {
          key: n.name,
          label: n.name,
          hint: known && catName(data.categories, known),
          pick() {
            edit(setDescription)(n.name)
            setTyped('')
            if (known && !parts) setCategoryId(known)
          },
        }
      }),
  )

  const value = parseAmount(amount)
  const split = parts && divide(parts, value)
  const valid = value !== null && !!date && (!split || split.ok)
  const people = who && !data.settings.members.includes(who) ? [who, ...data.settings.members] : data.settings.members
  const around = useAround(date, !txn)
  const already = value === null ? undefined : around.find((t) => t.kind === kind && Math.abs(t.amount - value) < 0.005)

  const save = () => {
    if (!valid) return
    const next: Txn = {
      ...(whole[0] ?? { id: newId(), source: 'manual' }),
      date,
      amount: value,
      description: description.trim() || (kind === 'income' ? 'Income' : 'Expense'),
      kind,
      categoryId: categoryId || undefined,
      who: who || undefined,
      ...(wasSplit && { batchId: undefined }),
    }
    // A split purchase is one transaction per category. When it's split just now, the first one is the one it was.
    const batchId = txn && isPart(txn) ? txn.batchId : newSplitId()
    const saved =
      parts && split
        ? parts.map((p, i): Txn => ({ ...next, id: p.id ?? (i || parts.some((x) => x.id === next.id) ? newId() : next.id), amount: split.amounts[i]!, categoryId: p.categoryId || undefined, batchId }))
        : [next]
    const learned = !parts && !wasSplit && categoryId && description.trim() && categoryId !== txn?.categoryId
    const rules = learned ? learnRule(data.rules, description, categoryId, kind) : undefined
    if (!txn) {
      addTxns(saved, rules)
      if (who) rememberWho(who)
    } else if (changed) editTxns(whole, saved, rules)
    onSaved?.(saved, whole)
    onClose()
  }

  return (
    <Dialog title={txn ? 'Edit transaction' : 'Add transaction'} onClose={onClose} onSubmit={save} dirty={changed}>
      <div className="seg">
        {(['expense', 'income'] as const).map((k) => (
          <button
            type="button"
            key={k}
            className={kind === k ? 'on' : ''}
            aria-pressed={kind === k}
            onClick={() => {
              if (k === kind) return
              edit(setKind)(k)
              setCategoryId('')
              setPicked(false)
              setParts((l) => l && l.map((p) => ({ ...p, categoryId: '' })))
            }}
          >
            {k === 'expense' ? 'Spent' : 'Income'}
          </button>
        ))}
      </div>
      <input
        className="big-amount"
        aria-label="Amount"
        inputMode="decimal"
        placeholder="$0.00"
        autoFocus={!txn}
        value={amount}
        onChange={(e) => edit(setAmount)(e.target.value.replace(/[^0-9.-]/g, ''))}
      />
      {already && (
        <p className="warn-box">
          Already added: {already.description || 'one without a name'}, {shortDate(already.date)}
          {already.who && ` (${already.who})`}. Add this one too if it's something else.
        </p>
      )}
      <div className="suggest-box">
        <input
          aria-label="What was it?"
          placeholder="What was it? (e.g. Costco)"
          value={description}
          onChange={(e) => onDescription(e.target.value)}
          onKeyDown={suggestions.onKey}
          {...suggestions.field}
        />
        {suggestions.list}
      </div>
      {parts ? (
        <SplitParts
          kind={kind}
          total={value}
          parts={parts}
          onChange={edit(setParts)}
          onStop={() => {
            setCategoryId(parts[0].categoryId)
            setPicked(true)
            edit(setParts)(null)
          }}
        />
      ) : (
        <div className="with-button">
          <CategorySelect
            kind={kind}
            value={categoryId}
            onChange={(id) => {
              edit(setCategoryId)(id)
              setPicked(true)
            }}
          />
          <button type="button" title="Divide it over more than one category" onClick={() => edit(setParts)([{ categoryId, amount: '' }, { categoryId: '', amount: '' }])}>
            Split
          </button>
        </div>
      )}
      <div className="row2">
        <DateInput aria-label="Date" value={date} onChange={edit(setDate)} />
        {people.length > 0 && (
          <select aria-label="Who" value={who} onChange={(e) => edit(setWho)(e.target.value)}>
            {txn && <option value="">No name</option>}
            {people.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        )}
      </div>
      {kind === 'expense' && <p className="hint">Refund? Enter a negative amount.</p>}
      <div className="ask-foot">
        {txn && (
          <button
            type="button"
            className="danger push-left"
            onClick={() => {
              deleteTxns(whole)
              onClose()
            }}
          >
            Delete
          </button>
        )}
        <button type="button" onClick={onClose}>
          Cancel
        </button>
        <button type="submit" className="primary" disabled={!valid}>
          {txn ? 'Save' : 'Add'}
        </button>
      </div>
    </Dialog>
  )
}
