import { useMemo, useState } from 'react'
import { useBudget } from '../lib/store'
import { currentMonth, monthOf, monthSummary, nextMonth, prevMonth } from '../lib/calc'
import { money, monthLabel, shortDate } from '../lib/format'
import { Card, CategorySelect, Meter, Signed, Stat } from '../components/ui'
import { QuickAdd } from '../components/QuickAdd'

export function MonthPage() {
  const { data, categorize, deleteTxns } = useBudget()
  // Open on this month if it has anything, else the latest month that does.
  const latest = data.txns.reduce((m, t) => (monthOf(t.date) > m ? monthOf(t.date) : m), '')
  const [month, setMonth] = useState(() => {
    const now = currentMonth()
    if (data.txns.some((t) => monthOf(t.date) === now)) return now
    return latest || (now < data.settings.startMonth ? data.settings.startMonth : now)
  })
  // Shared data can arrive after the first render; jump to it once.
  const [jumped, setJumped] = useState(false)
  if (!jumped && latest && !data.txns.some((t) => monthOf(t.date) === month)) {
    setJumped(true)
    setMonth(latest)
  }
  const [adding, setAdding] = useState(false)
  const [filter, setFilter] = useState('')
  const s = useMemo(() => monthSummary(data, month), [data, month])

  const txns = data.txns
    .filter((t) => monthOf(t.date) === month)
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
        <button className="primary add-txn" onClick={() => setAdding(true)}>
          + Add transaction
        </button>
      </div>

      <div className="stats">
        <Stat label={`Income (from ${monthLabel(prevMonth(month), { month: 'short' })})`} value={s.income} />
        <Stat label="Fixed bills" value={s.fixedTotal} />
        <Stat label="Everyday budget" value={s.semiTotal} hint={`${money(semiSpent)} spent`} />
        <Stat label="Goals" value={s.goalsTotal} />
        <Stat label="Left to split into banks" value={s.leftover} tone={s.leftover < 0 ? 'bad' : 'good'} />
      </div>

      {s.uncategorized.length > 0 && (
        <Card title={`${s.uncategorized.length} need a category`} className="attention">
          <p className="hint">Pick one and the app remembers it for next time.</p>
          <ul className="txn-list">
            {s.uncategorized.map((t) => (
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
      <Card title="Everyday spending">
        <table className="lines">
          <tbody>
            {s.semi.map((l) => (
              <tr key={l.category.id}>
                <td>
                  {l.category.name}
                  <Meter used={l.actual} total={l.budget} />
                </td>
                <td className="num">
                  {money(l.actual)} <span className="muted">/ {money(l.budget)}</span>
                </td>
                <td className="num">
                  <Signed value={l.net} />
                </td>
              </tr>
            ))}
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
        {txns.length === 0 ? (
          <p className="hint">Nothing yet. Add a transaction, or import a statement.</p>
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
      {adding && <QuickAdd onClose={() => setAdding(false)} defaultDate={month === currentMonth() ? undefined : `${month}-01`} />}
    </div>
  )
}
