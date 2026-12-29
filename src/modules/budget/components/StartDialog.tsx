import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Dialog } from '../../../core/Dialog'
import { useToast } from '../../../core/feedback'
import { money, monthLabel } from '../lib/format'
import type { MonthClose } from '../lib/model'
import { typedAmount } from '../lib/split'
import { beforeStart, payChanges, startBanks, startCheck } from '../lib/start'
import { useBudget, useMonthTxns } from '../lib/store'
import { parseAmount } from '../lib/utilities'
import { KIND_LABEL, Signed } from './ui'

const STEPS = ['What you have', 'Last pay', 'What each bank starts with']

/** "Start 2027": asked once, where the money is when the budget starts. Each step is saved when you go on. */
export const startTitle = (startMonth: string) => `Start ${startMonth.endsWith('-01') ? startMonth.slice(0, 4) : monthLabel(startMonth)}`

export function StartDialog({ onClose }: { onClose(): void }) {
  const { data, saveClose, saveCategories, addTxns, editTxns, deleteTxns } = useBudget()
  const toast = useToast()
  const [step, setStep] = useState(0)
  /** What was typed, by account, kind of income or bank. Anything else shows what's saved. */
  const [typed, setTyped] = useState<Record<string, string>>({})
  const [dirty, setDirty] = useState(false)

  const month = beforeStart(data)
  const name = monthLabel(month, { month: 'long' })
  const lastDay = `${name} ${new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0).getDate()}`
  const first = monthLabel(data.settings.startMonth, { month: 'long' })
  const saved = data.closes.find((c) => c.month === month)
  const txns = useMonthTxns(month)
  const income = (txns ?? []).filter((t) => t.kind === 'income')

  const accounts = data.accounts.filter((a) => !a.archived)
  const kinds = data.categories.filter((c) => c.kind === 'income' && !c.archived)
  const banks = startBanks(data)
  const main = banks.find((c) => c.isDefault)

  const shown = (key: string, now?: number) => typed[key] ?? (now ? typedAmount(now) : '')
  const value = (key: string, now?: number) => (key in typed ? (parseAmount(typed[key]) ?? 0) : (now ?? 0))
  const field = (key: string, label: string, now?: number, note?: string) => (
    <label key={key} className="start-line">
      <span>
        {label} {note && <span className="muted small">{note}</span>}
      </span>
      <input
        inputMode="decimal"
        placeholder="$0.00"
        aria-label={label}
        value={shown(key, now)}
        onChange={(e) => {
          setTyped({ ...typed, [key]: e.target.value.replace(/[^0-9.,-]/g, '') })
          setDirty(true)
        }}
      />
    </label>
  )

  const close: MonthClose = {
    month,
    closedAt: new Date().toISOString(),
    balances: Object.fromEntries(accounts.map((a) => [a.id, value(a.id, saved?.balances[a.id])])),
    cardsOwed: value('cards', saved?.cardsOwed),
  }
  const openings = new Map(banks.map((c) => [c.id, value(c.id, c.openingBalance)]))
  const check = useMemo(() => startCheck(data, close, openings), [data, typed]) // eslint-disable-line react-hooks/exhaustive-deps
  const left = check.totalShortOver

  const payOf = (id: string) => income.filter((t) => t.categoryId === id)
  const other = income.filter((t) => !kinds.some((c) => c.id === t.categoryId))
  const sum = (list: { amount: number }[]) => list.reduce((s, t) => s + t.amount, 0)

  const save = () => {
    if (step === 0) saveClose(close, true)
    if (step === 1) {
      const one = kinds.filter((c) => payOf(c.id).length < 2)
      const { add, change, remove } = payChanges(income, new Map(one.map((c) => [c.id, value(c.id, payOf(c.id)[0]?.amount)])), month, new Map(kinds.map((c) => [c.id, c.name])))
      if (add.length) addTxns(add)
      for (const [before, after] of change) editTxns([before], [after])
      if (remove.length) deleteTxns(remove, true)
      // What's saved shows from here on, so going back and on again adds nothing twice.
      setTyped((t) => Object.fromEntries(Object.entries(t).filter(([k]) => !kinds.some((c) => c.id === k))))
    }
    setDirty(false)
    if (step < 2) return setStep(step + 1)
    saveCategories(banks.map((c) => ({ ...c, openingBalance: openings.get(c.id) ?? 0 })))
    toast(`Saved. ${first} starts from here.`)
    onClose()
  }

  return (
    <Dialog title={startTitle(data.settings.startMonth)} onClose={onClose} onSubmit={save} dirty={dirty} className="start">
      <p className="ask-text" aria-live="polite">
        Step {step + 1} of 3: <strong>{step === 1 ? `${name}'s pay` : STEPS[step]}</strong>
      </p>

      {step === 0 && (
        <>
          <p className="ask-text">What's in each account on {lastDay}? Doing it earlier? Fill in what's there now, and come back that day to update it.</p>
          <div className="start-lines">
            {accounts.map((a) => field(a.id, a.name, saved?.balances[a.id], a.kind === 'cash' ? undefined : a.kind === 'invested' ? 'invested' : 'not for the banks'))}
            {field('cards', 'Owed on credit cards', saved?.cardsOwed)}
          </div>
          <p className="hint">
            Is an account missing? Add it in <Link to="/budget/setup" onClick={onClose}>Setup</Link>, under Accounts.
          </p>
        </>
      )}

      {step === 1 && (
        <>
          <p className="ask-text">
            Everything you were both paid in {name}. {first} is paid from it, so it isn't for the banks.
          </p>
          {txns ? (
            <div className="start-lines">
              {kinds.map((c) => {
                const there = payOf(c.id)
                if (there.length < 2) return field(c.id, c.name, there[0]?.amount)
                return (
                  <div key={c.id} className="start-line">
                    <span>
                      {c.name} <span className="muted small">{there.length} payments, on Month</span>
                    </span>
                    <span>{money(sum(there))}</span>
                  </div>
                )
              })}
              {other.length > 0 && (
                <div className="start-line">
                  <span>Other income in {name}</span>
                  <span>{money(sum(other))}</span>
                </div>
              )}
            </div>
          ) : (
            <p className="muted">Loading…</p>
          )}
          <p className="hint">It's added to {name} as income. If you import a {name} statement later, leave the pay out, or it counts twice.</p>
        </>
      )}

      {step === 2 && (
        <>
          <p className="ask-text">
            After what you owe on cards ({money(check.cardsOwed)}) and {name}'s pay ({money(check.reservedForNextMonth)}), you have{' '}
            <strong>{money(check.cash + check.invested - check.cardsOwed - check.reservedForNextMonth)}</strong>. Say how much of that is for each bank.
          </p>
          {(['bank', 'goal'] as const).map((k) => {
            const list = banks.filter((c) => c.kind === k)
            return (
              list.length > 0 && (
                <div key={k} className="start-lines" role="group" aria-label={KIND_LABEL[k]}>
                  <span className="start-group">{KIND_LABEL[k]}</span>
                  {list.map((c) => field(c.id, c.name, c.openingBalance, c.needsCash ? 'cash' : undefined))}
                </div>
              )
            )
          })}
          <div className="start-left" aria-live="polite">
            <span>
              {left < 0 ? 'Too much given out' : 'Left to give a bank'} <Signed value={left} />
            </span>
            {main && left > 0 && (
              <button
                type="button"
                className="small"
                onClick={() => {
                  setTyped({ ...typed, [main.id]: typedAmount(Math.round((Math.max(0, openings.get(main.id) ?? 0) + left) * 100) / 100) })
                  setDirty(true)
                }}
              >
                Put it in {main.name}
              </button>
            )}
          </div>
          {left < 0 && <p className="hint">The banks hold more than you have. Lower some of them, or check the accounts and the pay.</p>}
          {left >= 0 && check.cashShortOver < 0 && (
            <p className="hint">The banks marked “cash” come to {money(-check.cashShortOver)} more than your cash. That part would have to come out of investments.</p>
          )}
        </>
      )}

      <div className="ask-foot">
        {step > 0 && (
          <button type="button" className="push-left" onClick={() => setStep(step - 1)}>
            Back
          </button>
        )}
        <button type="submit" className="primary" disabled={step === 1 && !txns}>
          {step < 2 ? 'Next' : 'Done'}
        </button>
      </div>
    </Dialog>
  )
}
