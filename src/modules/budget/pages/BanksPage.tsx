import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useBudget } from '../lib/store'
import { at, balancesAt, currentMonth, goalExpected, goalMonthly, prevMonth, reconcile } from '../lib/calc'
import { money, money0, monthLabel } from '../lib/format'
import { Card, Signed, Stat } from '../components/ui'
import { BarList, type BarItem } from '../components/BarList'
import { MoveDialog } from '../components/MoveDialog'

const round2 = (n: number) => Math.round(n * 100) / 100
const shortMonth = (m: string) => monthLabel(m, { month: 'short', year: 'numeric' })

export function BanksPage() {
  const { data } = useBudget()
  const [moving, setMoving] = useState(false)
  const now = currentMonth()
  const asOf = now < data.settings.startMonth ? data.settings.startMonth : now
  const bal = useMemo(() => balancesAt(data, asOf), [data, asOf])
  const lastClose = [...data.closes].sort((a, b) => b.month.localeCompare(a.month))[0]
  const rec = useMemo(() => (lastClose ? reconcile(data, lastClose) : null), [data, lastClose])

  const current = data.categories.map((c) => at(c, asOf)).filter((c) => !c.archived)
  const banks = current.filter((c) => c.kind === 'bank')
  const goals = current.filter((c) => c.kind === 'goal')
  const balance = (id: string) => bal.get(id) ?? 0
  const banksTotal = round2(banks.reduce((s, c) => s + balance(c.id), 0))
  const goalsTotal = round2(goals.reduce((s, c) => s + balance(c.id), 0))
  const belowZero = banks.filter((c) => balance(c.id) < 0).length

  const bankBars: BarItem[] = banks.map((b) => {
    const v = balance(b.id)
    const meta = [
      b.needsCash ? 'Cash' : 'Can invest',
      b.isDefault ? 'gets leftovers' : null,
      b.cap ? `full at ${money0(b.cap)}` : 'no full size',
      b.cap && v > 0 ? `${Math.round((v / b.cap) * 100)}% full` : null,
    ]
    const details: [string, string][] = [['Balance', money(v)]]
    if (b.cap) {
      details.push(['Full at', money(b.cap)])
      details.push(v < b.cap ? ['To fill', money(b.cap - v)] : ['Over full by', money(v - b.cap)])
    }
    details.push(['Share of leftovers', `${b.sharePct ?? 0}% a month`])
    if (b.isDefault) details.push(['Also gets', 'unassigned share and under/overspending'])
    details.push(['Kept as', b.needsCash ? 'cash' : 'cash or investments'])
    return { id: b.id, name: b.name, meta: meta.filter(Boolean).join(' · '), value: v, full: b.cap, details }
  })

  const goalBars: BarItem[] = goals.map((g) => {
    const v = balance(g.id)
    const target = g.target ?? 0
    const expected = goalExpected(g, asOf)
    const done = target > 0 && v + 0.5 >= target
    const pastDue = !!g.endMonth && g.endMonth < asOf
    const status = done ? 'reached' : v + 0.5 >= expected ? 'on track' : `${money0(expected - v)} behind`
    const due = g.endMonth ? `by ${shortMonth(g.endMonth)}` : 'no end date'
    const details: [string, string][] = [
      ['Saved', money(v)],
      ['Target', money(target)],
    ]
    if (!done && g.startMonth && g.endMonth) details.push(['Should have by now', money(expected)])
    if (g.endMonth) details.push([pastDue ? 'Was due' : 'Due', monthLabel(g.endMonth)])
    if (g.startMonth && g.endMonth) details.push(['Adds each month', money(goalMonthly(g, asOf < g.startMonth ? g.startMonth : asOf))])
    return {
      id: g.id,
      name: g.name,
      meta: (
        <>
          of {money0(target)} {due} · <span className={done || status === 'on track' ? 'pos' : ''}>{status}</span>
        </>
      ),
      value: v,
      full: target,
      marker: !done && expected > 0 && expected < target ? expected : undefined,
      details,
    }
  })

  return (
    <div className="page">
      <div className="month-nav">
        <h1>Banks & goals</h1>
        {banks.length + goals.length > 1 && <button onClick={() => setMoving(true)}>Move money</button>}
      </div>
      <p className="muted">Balances through {monthLabel(asOf)}, including this month so far.</p>

      <div className="stats banks-summary">
        <Stat
          label="Savings banks"
          value={banksTotal}
          tone={banksTotal < 0 ? 'bad' : 'neutral'}
          hint={belowZero ? `${belowZero} of ${banks.length} below zero` : `${banks.length} banks`}
        />
        {goals.length > 0 && (
          <>
            <Stat label="Savings goals" value={goalsTotal} hint={`${goals.length} ${goals.length === 1 ? 'goal' : 'goals'}`} />
            <Stat label="Banks and goals together" value={round2(banksTotal + goalsTotal)} hint="Everything set aside" />
          </>
        )}
      </div>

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

      <Card title="Savings banks" action={<strong className="card-total"><Signed value={banksTotal} /></strong>}>
        {banks.length ? (
          <>
            <BarList items={bankBars} label="Savings bank balances" />
            <p className="hint">
              Each bar fills up as the bank gets closer to its full size. A bank with no full size gets a full bar when
              it's above zero. An empty bar means the bank is at or below zero. Point at or tap a bank for details, or press its
              name to see it month by month.
            </p>
          </>
        ) : (
          <p className="muted">No banks yet. Add them in Setup.</p>
        )}
      </Card>

      {goals.length > 0 && (
        <Card title="Savings goals" action={<strong className="card-total"><Signed value={goalsTotal} /></strong>}>
          <BarList items={goalBars} label="Savings goal progress" />
          <p className="hint">Each bar fills up toward the goal's target. The dashed line is where it should be by now.</p>
        </Card>
      )}

      {lastClose && lastClose.month < prevMonth(now) && (
        <p className="hint">Last close was {monthLabel(lastClose.month)}. Close newer months to keep the cash check current.</p>
      )}
      {moving && <MoveDialog onClose={() => setMoving(false)} />}
    </div>
  )
}
