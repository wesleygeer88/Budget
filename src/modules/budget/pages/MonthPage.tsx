import { useMemo, useState } from 'react'
import { useBudget, useMonthTxns } from '../lib/store'
import { activeMonths, currentMonth, monthSummary, needsCategory, nextMonth, prevMonth } from '../lib/calc'
import { money, monthLabel, shortDate, today } from '../lib/format'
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
  const s = useMemo(() => monthSummary(data, month), [data, month])
  // Log saves on today's date in the current month, else on the 1st of the month on screen.
  const logDate = month === currentMonth() ? today() : `${month}-01`

  const uncategorized = (monthTxns ?? []).filter((t) => needsCategory(t, data.categories))
  const txns = (monthTxns ?? [])
    .filter((t) => !filter || t.description.toLowerCase().includes(filter.toLowerCase()))
    .sort((a, b) => b.date.localeCompare(a.date))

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
                <tr key={l.category.id}>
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
                </tr>
              )
            })}
          </tbody>
        </table>
        <p className="hint">Whatever is left over (or overspent) here moves into your default bank at month end.</p>
      </Card>

      <Card title="Savings banks this month">
        <table className="lines">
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
              <tr key={b.category.id}>
                <td>
                  {b.category.name}
                  {b.category.isDefault && <span className="tag">default</span>}
                </td>
                <td className="num">{money(b.allocation)}</td>
                <td className="num">{money(b.spent)}</td>
                <td className="num">
                  <Signed value={b.change} />
                </td>
              </tr>
            ))}
            {s.goals
              .filter((g) => g.monthly || g.spent)
              .map((g) => (
                <tr key={g.category.id}>
                  <td>
                    {g.category.name}
                    <span className="tag">goal</span>
                  </td>
                  <td className="num">{money(g.monthly)}</td>
                  <td className="num">{money(g.spent)}</td>
                  <td className="num">
                    <Signed value={g.change} />
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </Card>

      <Card title="Fixed bills">
        <table className="lines">
          <tbody>
            {s.fixed.map((l) => (
              <tr key={l.category.id}>
                <td>{l.category.name}</td>
                <td className="num">{money(l.actual)}</td>
                <td className="num">{l.net !== 0 && <Signed value={l.net} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      </div>

      <Card
        title={`Transactions (${txns.length})`}
        action={<input className="search" placeholder="Search" value={filter} onChange={(e) => setFilter(e.target.value)} />}
      >
        {!monthTxns ? (
          <p className="hint">Loading…</p>
        ) : txns.length === 0 ? (
          <p className="hint">{filter ? 'Nothing matches.' : 'Nothing yet. Add a transaction, or import a statement.'}</p>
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
