import { useMemo, useState } from 'react'
import { useBudget } from '../lib/store'
import { useMonth } from '../lib/useMonth'
import { parseAmount } from '../lib/utilities'
import { balancesAt, currentMonth, monthSummary, nextMonth, prevMonth, reconcile } from '../lib/calc'
import { money, monthLabel } from '../lib/format'
import { Card, Signed, Stat } from '../components/ui'
import type { MonthClose } from '../lib/model'

/** Month-end: see how each bank grew or shrank, enter real account balances, check short/over. */
export function ClosePage() {
  const { data, saveClose } = useBudget()
  const [usual] = useState(() => {
    const last = prevMonth(currentMonth())
    return last < data.settings.startMonth ? data.settings.startMonth : last
  })
  const [month, setMonth] = useMonth(usual)
  const existing = data.closes.find((c) => c.month === month)
  const previous = [...data.closes].filter((c) => c.month < month).sort((a, b) => b.month.localeCompare(a.month))[0]
  const [balances, setBalances] = useState<Record<string, string>>({})
  const [cardsOwed, setCardsOwed] = useState<string>('')

  const seeded = (id: string) => balances[id] ?? String(existing?.balances[id] ?? previous?.balances[id] ?? '')
  const cards = cardsOwed !== '' ? cardsOwed : String(existing?.cardsOwed ?? '')

  const draft: MonthClose = {
    month,
    closedAt: new Date().toISOString(),
    balances: Object.fromEntries(data.accounts.map((a) => [a.id, parseAmount(seeded(a.id)) ?? 0])),
    cardsOwed: parseAmount(cards) ?? 0,
  }
  const s = useMemo(() => monthSummary(data, month), [data, month])
  const balance = useMemo(() => balancesAt(data, month), [data, month])
  const rec = reconcile(data, draft)

  const switchMonth = (m: string) => {
    setMonth(m)
    setBalances({})
    setCardsOwed('')
  }

  return (
    <div className="page">
      <div className="month-nav">
        <button className="ghost" onClick={() => switchMonth(prevMonth(month))} aria-label="Previous month">
          ‹
        </button>
        <h1>Close {monthLabel(month)}</h1>
        <button className="ghost" onClick={() => switchMonth(nextMonth(month))} aria-label="Next month">
          ›
        </button>
      </div>
      {existing && <p className="muted">Closed {new Date(existing.closedAt).toLocaleDateString()}. Saving again updates it.</p>}

      <Card title="1. How the banks moved">
        <table className="lines">
          <thead>
            <tr>
              <th>Bank</th>
              <th className="num">Change</th>
              <th className="num">Balance</th>
            </tr>
          </thead>
          <tbody>
            {[...s.banks.map((b) => ({ c: b.category, change: b.change })), ...s.goals.map((g) => ({ c: g.category, change: g.change }))].map(
              ({ c, change }) => (
                <tr key={c.id}>
                  <td>
                    {c.name}
                    {c.needsCash && <span className="tag cash">cash</span>}
                  </td>
                  <td className="num">
                    <Signed value={change} />
                  </td>
                  <td className="num">{money(balance.get(c.id) ?? 0)}</td>
                </tr>
              ),
            )}
          </tbody>
        </table>
        <p className="hint">Calculated from this month's income split and spending. Nothing to copy by hand.</p>
      </Card>

      <Card title="2. What's actually in your accounts">
        <div className="form-grid">
          {data.accounts
            .filter((a) => !a.archived)
            .map((a) => (
              <label key={a.id}>
                <span>
                  {a.name} <span className="muted small">({a.kind})</span>
                </span>
                <input
                  inputMode="decimal"
                  value={seeded(a.id)}
                  onChange={(e) => setBalances({ ...balances, [a.id]: e.target.value.replace(/[^0-9.-]/g, '') })}
                />
              </label>
            ))}
          <label>
            <span>Owed on credit cards</span>
            <input inputMode="decimal" value={cards} onChange={(e) => setCardsOwed(e.target.value.replace(/[^0-9.-]/g, ''))} />
          </label>
        </div>
        {previous && !existing && <p className="hint">Pre-filled from your {monthLabel(previous.month)} close.</p>}
      </Card>

      <Card title="3. Short or over" className={rec.cashShortOver < 0 ? 'attention' : ''}>
        <div className="stats">
          <Stat label="Cash after cards" value={rec.cash - rec.cardsOwed} />
          <Stat label={`Held for ${monthLabel(nextMonth(month), { month: 'long' })}`} value={rec.reservedForNextMonth} />
          <Stat label="Cash banks need" value={rec.cashPromised} />
          <Stat label={rec.cashShortOver < 0 ? 'Cash short' : 'Cash over'} value={rec.cashShortOver} tone={rec.cashShortOver < 0 ? 'bad' : 'good'} />
        </div>
        <div className="stats">
          <Stat label="Invested" value={rec.invested} />
          <Stat label="All banks & goals" value={rec.totalPromised} />
          <Stat
            label={rec.totalShortOver < 0 ? 'Short overall' : 'Unassigned overall'}
            value={rec.totalShortOver}
            tone={rec.totalShortOver < 0 ? 'bad' : 'neutral'}
            hint="Cash + investments vs. everything the banks promise"
          />
        </div>
        <button className="primary" onClick={() => saveClose(draft)}>
          {existing ? 'Update close' : `Close ${monthLabel(month, { month: 'long' })}`}
        </button>
      </Card>
    </div>
  )
}
