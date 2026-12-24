import { Fragment, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { NotFound } from '../../../core/NotFound'
import { at, bankHistory, currentMonth } from '../lib/calc'
import { money, money0, monthLabel } from '../lib/format'
import { useBudget } from '../lib/store'
import { MoveDialog } from '../components/MoveDialog'
import { Card, Signed } from '../components/ui'

/** One savings bank or goal, month by month: how it got to what it holds. */
export function BankPage() {
  const { id = '' } = useParams()
  const { data } = useBudget()
  const [moving, setMoving] = useState(false)
  const now = currentMonth()
  const asOf = now < data.settings.startMonth ? data.settings.startMonth : now
  const months = useMemo(() => bankHistory(data, id, asOf).reverse(), [data, id, asOf])
  const known = data.categories.find((c) => c.id === id && (c.kind === 'bank' || c.kind === 'goal'))
  if (!known) return <NotFound to="/budget/banks" back="Go to Banks" />

  const c = at(known, asOf)
  const balance = months[0]?.balance ?? c.openingBalance ?? 0
  const full = c.kind === 'goal' ? c.target : c.cap
  const anyMoved = months.some((m) => m.moved)
  const about =
    c.kind === 'goal'
      ? `Savings goal of ${money0(c.target ?? 0)}${c.endMonth ? `, by ${monthLabel(c.endMonth)}` : ''}`
      : [`Savings bank`, `${c.sharePct ?? 0}% of the leftovers`, c.isDefault && 'gets what isn’t assigned', c.cap && `full at ${money0(c.cap)}`].filter(Boolean).join(' · ')

  return (
    <div className="page">
      <p className="crumb">
        <Link to="/budget/banks">‹ Banks</Link>
      </p>
      <div className="month-nav">
        <h1>
          {c.name}
          {c.archived && <span className="tag">removed</span>}
        </h1>
        <button onClick={() => setMoving(true)}>Move money</button>
      </div>
      <Card>
        <p className="bank-now">
          <strong>
            <Signed value={balance} />
          </strong>
          {!!full && balance > 0 && <span className="muted">{Math.round((balance / full) * 100)}% full</span>}
        </p>
        <p className="muted">{about}</p>
      </Card>
      <Card title="Month by month">
        {months.length === 0 ? (
          <p className="hint">Nothing yet.</p>
        ) : (
          <div className="scroll-x">
            <table className="lines bank-lines">
              <thead>
                <tr>
                  <th>Month</th>
                  <th className="num">Added</th>
                  <th className="num">Spent</th>
                  {anyMoved && <th className="num">Moved</th>}
                  <th className="num">Holds</th>
                </tr>
              </thead>
              <tbody>
                {months.map((m, i) => {
                  const year = m.month.slice(0, 4)
                  return (
                    <Fragment key={m.month}>
                      {months[i - 1]?.month.slice(0, 4) !== year && (
                        <tr className="group">
                          <td colSpan={anyMoved ? 5 : 4}>{year}</td>
                        </tr>
                      )}
                      <tr>
                        <td>
                          <Link to={`/budget/month?m=${m.month}&c=${id}`} aria-label={monthLabel(m.month)}>
                            {monthLabel(m.month, { month: 'short' })}
                          </Link>
                        </td>
                        <td className="num">{money(m.added)}</td>
                        <td className="num">{money(m.spent)}</td>
                        {anyMoved && <td className="num">{m.moved ? money(m.moved) : ''}</td>}
                        <td className="num">
                          <Signed value={m.balance} />
                        </td>
                      </tr>
                    </Fragment>
                  )
                })}
                {!!c.openingBalance && (
                  <tr>
                    <td>Start</td>
                    <td colSpan={anyMoved ? 3 : 2} className="muted">
                      Starting balance in Setup
                    </td>
                    <td className="num">{money(c.openingBalance)}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
        <p className="hint">Press a month to see what was spent from {c.name} in it{c.isDefault ? '. It also gets what Everyday spending and Fixed bills leave over, or pays what they go over' : ''}.</p>
      </Card>
      {moving && <MoveDialog {...(balance < 0 ? { to: id } : { from: id })} onClose={() => setMoving(false)} />}
    </div>
  )
}
