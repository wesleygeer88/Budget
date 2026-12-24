import { useState, type MouseEvent } from 'react'
import { useToast } from '../../../core/feedback'
import { leftAfter } from '../lib/left'
import type { Category, ISODate } from '../lib/model'
import { useBudget } from '../lib/store'
import { parseAmount, utilityLogTxn } from '../lib/utilities'

/**
 * The small Log button on the Electric, Gas and Water rows of the Month page. Tap it, type an amount and
 * press Add (or Enter): it's added to that line as a spending entry named "Electric bill" (or Gas, Water).
 * Escape or × closes it. Tapping away closes it too, unless something has been typed.
 */
export function LogButton({
  category,
  date,
  open,
  onOpen,
  onClose,
}: {
  category: Category
  /** The day the entry is saved on. */
  date: ISODate
  open: boolean
  onOpen: () => void
  onClose: () => void
}) {
  return (
    <>
      <button
        type="button"
        className="log-btn"
        aria-label={`Log ${category.name}`}
        title={`Add an amount to ${category.name}`}
        // Keep its space while the box is open, so the row doesn't jump.
        style={open ? { visibility: 'hidden' } : undefined}
        onClick={onOpen}
      >
        Log
      </button>
      {open && <LogForm category={category} date={date} onClose={onClose} />}
    </>
  )
}

function LogForm({ category, date, onClose }: { category: Category; date: ISODate; onClose: () => void }) {
  const { data, addTxns } = useBudget()
  const toast = useToast()
  const [amount, setAmount] = useState('')
  const value = parseAmount(amount)

  const save = () => {
    if (value === null) return
    const added = [utilityLogTxn(category, value, date)]
    addTxns(added)
    const left = leftAfter(data, added)
    if (left) toast(left)
    onClose()
  }

  // Buttons in the box must not take focus from the amount on press, or the box could close before the press lands.
  const keepFocus = (e: MouseEvent) => e.preventDefault()

  return (
    <form
      className="log-form"
      aria-label={`Log ${category.name}`}
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          onClose()
        }
      }}
      onBlur={(e) => {
        if (!amount && !e.currentTarget.contains(e.relatedTarget as Node | null)) onClose()
      }}
    >
      <input
        autoFocus
        inputMode="decimal"
        placeholder="$0.00"
        aria-label={`Amount for ${category.name}`}
        value={amount}
        onChange={(e) => setAmount(e.target.value.replace(/[^0-9.,$-]/g, ''))}
      />
      <button type="submit" className="primary" disabled={value === null} onMouseDown={keepFocus}>
        Add
      </button>
      <button type="button" className="icon" aria-label="Cancel" onMouseDown={keepFocus} onClick={onClose}>
        ×
      </button>
    </form>
  )
}
