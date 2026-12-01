import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useBudget } from '../lib/store'
import { balancesAt, currentMonth, goalExpected, prevMonth, reconcile } from '../lib/calc'
import { money, monthLabel } from '../lib/format'
import { Card, Meter, Signed, Stat } from '../components/ui'

export function BanksPage() {
  const { data } = useBudget()
  const now = currentMonth()
  const asOf = now < data.settings.startMonth ? data.settings.startMonth : now
  const bal = useMemo(() => balancesAt(data, asOf), [data, asOf])
  const lastClose = [...data.closes].sort((a, b) => b.month.localeCompare(a.month))[0]
  const rec = useMemo(() => (lastClose ? reconcile(data, lastClose) : null), [data, lastClose])

  const banks = data.categories.filter((c) => c.kind === 'bank' && !c.archived)
  const goals = data.categories.filter((c) => c.kind === 'goal' && !c.archived)
  const total = [...banks, ...goals].reduce((s, c) => s + (bal.get(c.id) ?? 0), 0)

  return (
    <div className="page">
      <h1>Banks & goals</h1>
      <p className="muted">Balances through {monthLabel(asOf)}, including this month so far.</p>

      {rec ? (
        <Card title={`Cash check (${monthLabel(rec.month)} close)`} className={rec.cashShortOver < 0 ? 'attention' : ''}>
          <div className="stats">
            <Stat label="Cash you have (after cards)" value={rec.cash - rec.cardsOwed} />
            <Stat label="Held for next month" value={rec.reservedForNextMonth} />
            <Stat label="Promised to cash banks" value={rec.cashPromised} />
            <Stat
              label={rec.cashShortOver < 0 ? 'Cash short' : 'Cash over'}
              value={rec.cashShortOver}
              tone={rec.cashShortOver < 0 ? 'bad' : 'good'}
            />
          </div>
          {rec.cashShortOver < 0 && (
            <p>
              Your cash-only banks promise {money(-rec.cashShortOver)} more than the cash you hold. Move money out of
              investments, lower a bank's share, or mark a bank as OK to invest.
            </p>
          )}
        </Card>
      ) : (
        <Card className="attention">
          <p>
            Do a <Link to="../close">month-end close</Link> to see whether your cash covers what your banks promise.
          </p>
        </Card>
      )}

      <Card title="Savings banks" action={<strong>{money(total)}</strong>}>
        <table className="lines">
          <tbody>
            {banks.map((b) => {
              const v = bal.get(b.id) ?? 0
              return (
                <tr key={b.id}>
                  <td>
                    {b.name}
                    {b.isDefault && <span className="tag">default</span>}
                    <span className={`tag ${b.needsCash ? 'cash' : 'inv'}`}>{b.needsCash ? 'cash' : 'can invest'}</span>
                    {b.cap ? <Meter used={v} total={b.cap} /> : null}
                  </td>
                  <td className="num">
                    <Signed value={v} />
                    {b.cap ? <div className="muted small">{Math.round((v / b.cap) * 100)}% of {money(b.cap)}</div> : null}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </Card>

      {goals.length > 0 && (
        <Card title="Savings goals">
          <table className="lines">
            <tbody>
              {goals.map((g) => {
                const v = bal.get(g.id) ?? 0
                const expected = goalExpected(g, asOf)
                return (
                  <tr key={g.id}>
                    <td>
                      {g.name}
                      <Meter used={v} total={g.target ?? 0} />
                      <div className="muted small">
                        {g.endMonth ? `by ${monthLabel(g.endMonth, { month: 'short', year: 'numeric' })}` : 'no end date'}
                        {' · '}
                        {v + 0.5 >= expected ? 'on track' : `${money(expected - v)} behind`}
                      </div>
                    </td>
                    <td className="num">
                      {money(v)} <div className="muted small">of {money(g.target ?? 0)}</div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </Card>
      )}
      {lastClose && lastClose.month < prevMonth(now) && (
        <p className="hint">Last close was {monthLabel(lastClose.month)}. Close newer months to keep the cash check current.</p>
      )}
    </div>
  )
}
