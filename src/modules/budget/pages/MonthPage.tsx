import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useBudget, useMonthTxns } from '../lib/store'
import { activeMonths, currentMonth, monthSummary, needsCategory, nextMonth, prevMonth } from '../lib/calc'
import { money, monthLabel, shortDate, today } from '../lib/format'
import type { Category } from '../lib/model'
import { isUtility } from '../lib/utilities'
import { Card, CategorySelect, Meter, Signed, Stat } from '../components/ui'
import { QuickAdd } from '../components/QuickAdd'
import { ImportDialog } from '../components/ImportDialog'
import { LogButton } from '../components/LogButton'

export function MonthPage() {
  const { data, categorize, deleteTxns } = useBudget()
  // Open on this month if it has anything, else the latest month that does.
  const [month, setMonth] = useState(() => {
    const now = currentMonth()
    const active = activeMonths(data.totals)
    if (active.includes(now)) return now
    return active[active.length - 1] || (now < data.settings.startMonth ? data.settings.startMonth : now)
  })
  const monthTxns = useMonthTxns(month)
  const [adding, setAdding] = useState(false)
  const [importing, setImporting] = useState(false)
  const [filter, setFilter] = useState('')
  // Which utility row's Log box is open, as "month|categoryId" (so it closes when the month changes).
  const [logging, setLogging] = useState<string | null>(null)
  // The category picked in the tables at the top: the transactions list shows only that one. It stays
  // picked when you change months, so you can compare a category month to month.
  const [picked, setPicked] = useState<string | null>(null)
  const pickedCat = picked ? data.categories.find((c) => c.id === picked) : undefined
  const listRef = useRef<HTMLElement>(null)
  const jumpToList = useRef(false)
  const s = useMemo(() => monthSummary(data, month), [data, month])
  // Log saves on today's date in the current month, else on the 1st of the month on screen.
  const logDate = month === currentMonth() ? today() : `${month}-01`

  /** Show only this category's transactions (and scroll down to them), or show all again if it's already picked. */
  const pick = (id: string) => {
    const next = picked === id ? null : id
    jumpToList.current = next !== null
    setPicked(next)
  }

  // After picking, bring the list into view, unless its top is already on screen with room to show it.
  useEffect(() => {
    if (!jumpToList.current) return
    jumpToList.current = false
    const el = listRef.current
    if (!el) return
    const top = el.getBoundingClientRect().top
    const covered = parseFloat(getComputedStyle(el).scrollMarginTop) || 0
    if (top >= covered && top <= window.innerHeight - 240) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' })
  }, [picked])

  const uncategorized = (monthTxns ?? []).filter((t) => needsCategory(t, data.categories))
  const txns = (monthTxns ?? [])
    .filter((t) => !pickedCat || t.categoryId === pickedCat.id)
    .filter((t) => !filter || t.description.toLowerCase().includes(filter.toLowerCase()))
    .sort((a, b) => b.date.localeCompare(a.date))
  const emptyText = filter
    ? 'Nothing matches.'
    : pickedCat
      ? `No ${pickedCat.name} transactions in ${monthLabel(month, { month: 'long' })}.` +
        (pickedCat.kind === 'fixed' ? ` A fixed bill with none counts as paid at its usual ${money(pickedCat.amount ?? 0)}.` : '')
      : 'Nothing yet. Add a transaction, or import a statement.'

  const semiSpent = s.semi.reduce((a, l) => a + l.actual, 0)

  return (
    <div className="page">
      <div className="month-head">
        <div className="month-nav">
          <button className="ghost" onClick={() => setMonth(prevMonth(month))} aria-label="Previous month">
            ‹
          </button>
          <h1>{monthLabel(month)}</h1>
          <button className="ghost" onClick={() => setMonth(nextMonth(month))} aria-label="Next month">
            ›
          </button>
        </div>
        <div className="month-actions">
          <button className="import-btn" onClick={() => setImporting(true)}>
            Import
          </button>
          <button className="primary add-txn" onClick={() => setAdding(true)}>
            + Add transaction
          </button>
        </div>
      </div>

      <div className="stats">
        <Stat label={`Income (from ${monthLabel(prevMonth(month), { month: 'short' })})`} value={s.income} />
        <Stat label="Fixed bills" value={s.fixedTotal} />
        <Stat label="Everyday budget" value={s.semiTotal} hint={`${money(semiSpent)} spent`} />
        <Stat label="Goals" value={s.goalsTotal} />
        <Stat label="Left to split into banks" value={s.leftover} tone={s.leftover < 0 ? 'bad' : 'good'} />
      </div>

      {uncategorized.length > 0 && (
        <Card title={`${uncategorized.length} need a category`} className="attention">
          <p className="hint">Pick one and the app remembers it for next time.</p>
          <ul className="txn-list">
            {uncategorized.map((t) => (
              <li key={t.id}>
                <span className="t-date">{shortDate(t.date)}</span>
                <span className="t-desc">{t.description}</span>
                <span className="t-amt">{money(t.amount)}</span>
                <CategorySelect value={t.categoryId} onChange={(id) => id && categorize(t.id, id)} />
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="month-grid">
      <Card title="Everyday spending" className="semi-card">
        <table className="lines">
          <tbody>
            {s.semi.map((l) => {
              const utility = isUtility(l.category)
              const logKey = `${month}|${l.category.id}`
              return (
                <PickRow key={l.category.id} category={l.category} picked={picked} onPick={pick}>
                  <td>
                    {l.category.name}
                    <Meter used={l.actual} total={l.budget} />
                  </td>
                  <td className={utility ? 'num log-cell' : 'num'}>
                    <span className="figure">
                      {money(l.actual)} <span className="muted">/ {money(l.budget)}</span>
                    </span>
                    {utility && (
                      <LogButton
                        category={l.category}
                        date={logDate}
                        open={logging === logKey}
                        onOpen={() => setLogging(logKey)}
                        onClose={() => setLogging((k) => (k === logKey ? null : k))}
                      />
                    )}
                  </td>
                  <td className="num">
                    <Signed value={l.net} />
                  </td>
                </PickRow>
              )
            })}
          </tbody>
        </table>
        <p className="hint">Whatever is left over (or overspent) here moves into your default bank at month end.</p>
      </Card>

      <Card title="Fixed bills">
        <table className="lines">
          <tbody>
            {s.fixed.map((l) => (
              <PickRow key={l.category.id} category={l.category} picked={picked} onPick={pick}>
                <td>{l.category.name}</td>
                <td className="num">{money(l.actual)}</td>
                <td className="num">{l.net !== 0 && <Signed value={l.net} />}</td>
              </PickRow>
            ))}
          </tbody>
        </table>
      </Card>

      <Card title="Savings banks this month" className="wide">
        <div className="scroll-x">
          <table className="lines bank-lines">
            <thead>
              <tr>
                <th>Bank</th>
                <th className="num">Added</th>
                <th className="num">Spent</th>
                <th className="num">Change</th>
              </tr>
            </thead>
            <tbody>
              {s.banks.map((b) => (
                <PickRow key={b.category.id} category={b.category} picked={picked} onPick={pick}>
                  <td>
                    {b.category.name}
                    {b.category.isDefault && <span className="tag">default</span>}
                  </td>
                  <td className="num">{money(b.allocation)}</td>
                  <td className="num">{money(b.spent)}</td>
                  <td className="num">
                    <Signed value={b.change} />
                  </td>
                </PickRow>
              ))}
              {s.goals
                .filter((g) => g.monthly || g.spent)
                .map((g) => (
                  <PickRow key={g.category.id} category={g.category} picked={picked} onPick={pick}>
                    <td>
                      {g.category.name}
                      <span className="tag">goal</span>
                    </td>
                    <td className="num">{money(g.monthly)}</td>
                    <td className="num">{money(g.spent)}</td>
                    <td className="num">
                      <Signed value={g.change} />
                    </td>
                  </PickRow>
                ))}
            </tbody>
          </table>
        </div>
      </Card>

      </div>

      <Card
        ref={listRef}
        className="txn-card"
        title={`Transactions (${txns.length})`}
        action={<input className="search" placeholder="Search" value={filter} onChange={(e) => setFilter(e.target.value)} />}
      >
        {pickedCat ? (
          <div className="txn-filter">
            <span>
              Showing only <strong>{pickedCat.name}</strong>
            </span>
            <button className="small" onClick={() => setPicked(null)}>
              Show all
            </button>
          </div>
        ) : (
          <p className="hint txn-tip">Click or tap any category above to see only its transactions.</p>
        )}
        {!monthTxns ? (
          <p className="hint">Loading…</p>
        ) : txns.length === 0 ? (
          <p className="hint">{emptyText}</p>
        ) : (
          <ul className="txn-list">
            {txns.map((t) => (
              <li key={t.id} className={t.kind === 'income' ? 'income' : ''}>
                <span className="t-date">{shortDate(t.date)}</span>
                <span className="t-desc">
                  {t.description}
                  {t.who && <span className="muted"> · {t.who}</span>}
                </span>
                <span className="t-amt">{t.kind === 'income' ? '+' : ''}{money(t.amount)}</span>
                <CategorySelect kind={t.kind} value={t.categoryId} onChange={(id) => id && categorize(t.id, id)} />
                <button className="icon" aria-label="Delete" onClick={() => deleteTxns([t.id])}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
        {s.incomeReceived > 0 && (
          <p className="hint">
            {money(s.incomeReceived)} income received this month funds {monthLabel(nextMonth(month), { month: 'long' })}.
          </p>
        )}
      </Card>

      <button className="fab" onClick={() => setAdding(true)} aria-label="Add transaction">
        +
      </button>
      {importing && <ImportDialog onClose={() => setImporting(false)} />}
      {adding && <QuickAdd onClose={() => setAdding(false)} defaultDate={month === currentMonth() ? undefined : `${month}-01`} />}
    </div>
  )
}

/** Clicks on these inside a row do their own thing (like a Log button) instead of picking the row. */
const CONTROLS = 'button, a, input, select, textarea, label, form'

/**
 * A category row in the tables at the top of the Month page. Click or tap it (or press Enter on it) to show
 * only that category's transactions in the list below; click it again to show them all.
 */
function PickRow({
  category,
  picked,
  onPick,
  children,
}: {
  category: Category
  picked: string | null
  onPick: (id: string) => void
  children: ReactNode
}) {
  const on = picked === category.id
  return (
    <tr
      className={on ? 'pickable picked' : 'pickable'}
      tabIndex={0}
      aria-current={on ? 'true' : undefined}
      onClick={(e) => {
        const control = (e.target as Element).closest(CONTROLS)
        if (control && e.currentTarget.contains(control)) return
        onPick(category.id)
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' || e.target !== e.currentTarget) return
        e.preventDefault()
        onPick(category.id)
      }}
    >
      {children}
    </tr>
  )
}
