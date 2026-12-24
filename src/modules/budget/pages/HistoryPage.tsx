import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useBudget } from '../lib/store'
import { currentMonth } from '../lib/calc'
import { money0 } from '../lib/format'
import type { CategoryKind } from '../lib/model'
import { Card, KIND_LABEL } from '../components/ui'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const GROUPS: CategoryKind[] = ['fixed', 'semi', 'bank', 'goal']

/** Year at a glance: spending per category per month, income, and what was left. */
export function HistoryPage() {
  const { data } = useBudget()
  const years = useMemo(() => [...new Set(data.totals.map((t) => Number(t.month.slice(0, 4))))].sort((a, b) => b - a), [data.totals])
  const [year, setYear] = useState<number | undefined>(years[0])
  const y = year ?? years[0]

  const grid = useMemo(() => {
    const cell = new Map<string, number[]>()
    const income = Array(12).fill(0)
    const spent = Array(12).fill(0)
    for (const t of data.totals) {
      if (!t.month.startsWith(String(y))) continue
      const mi = Number(t.month.slice(5)) - 1
      if (t.kind === 'income') {
        income[mi] += t.total
        continue
      }
      spent[mi] += t.total
      const key = t.categoryId ?? '_none'
      const row = cell.get(key) ?? Array(12).fill(0)
      row[mi] += t.total
      cell.set(key, row)
    }
    return { cell, income, spent }
  }, [data.totals, y])

  // Not everything fits on a phone: start at the newest month, not at January.
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const last = MONTHS.reduce((m, _, i) => (grid.income[i] || grid.spent[i] ? i : m), 0)
    const head = box.current?.querySelectorAll<HTMLElement>('thead th')[last + 1]
    if (head) box.current!.scrollLeft = head.offsetLeft + head.offsetWidth - box.current!.clientWidth
    // Only when another year is shown, not when a figure changes.
    // oxlint-disable-next-line exhaustive-deps
  }, [y])

  if (!years.length) {
    return (
      <div className="page">
        <h1>History</h1>
        <Card>
          <p className="muted">No data yet. Import an old budget sheet or a statement to see a year here.</p>
        </Card>
      </div>
    )
  }

  const sum = (a: number[]) => a.reduce((s, v) => s + v, 0)
  const monthKey = (i: number) => `${y}-${String(i + 1).padStart(2, '0')}`
  /** The average over the months that had anything of the kind, without the month that isn't over yet. */
  const average = (a: number[], kind: number[]) => {
    const counted = a.filter((_, i) => kind[i] !== 0 && monthKey(i) !== currentMonth())
    return counted.length ? money0(sum(counted) / counted.length) : ''
  }
  /** One row's figures; each one opens the transactions behind it. */
  const figures = (category: string, values: number[]) => {
    const to = (when: string) => `/budget/transactions?${new URLSearchParams({ category, when })}`
    return (
      <>
        {values.map((v, i) => (
          <td key={i} className="num">
            {v ? <Link to={to(monthKey(i))}>{money0(v)}</Link> : ''}
          </td>
        ))}
        <td className="num">
          <Link to={to(String(y))}>{money0(sum(values))}</Link>
        </td>
        <td className="num muted">{average(values, category === 'income' ? grid.income : grid.spent)}</td>
      </>
    )
  }
  const rowsFor = (kind: CategoryKind) =>
    data.categories
      .filter((c) => c.kind === kind && grid.cell.has(c.id))
      .sort((a, b) => sum(grid.cell.get(b.id)!) - sum(grid.cell.get(a.id)!))

  return (
    <div className="page">
      <div className="month-nav">
        <h1>History</h1>
        <select aria-label="Year" value={y} onChange={(e) => setYear(Number(e.target.value))}>
          {years.map((yr) => (
            <option key={yr}>{yr}</option>
          ))}
        </select>
      </div>
      <Card>
        <div className="scroll-x" ref={box}>
          <table className="history">
            <thead>
              <tr>
                <th />
                {MONTHS.map((m) => (
                  <th key={m} className="num">
                    {m}
                  </th>
                ))}
                <th className="num">Total</th>
                <th className="num">A month</th>
              </tr>
            </thead>
            <tbody>
              <tr className="em">
                <td>Income received</td>
                {figures('income', grid.income)}
              </tr>
              {GROUPS.map((k) => {
                const rows = rowsFor(k)
                if (!rows.length) return null
                return [
                  <tr key={k} className="group">
                    <td>{KIND_LABEL[k]}</td>
                    <td colSpan={14} />
                  </tr>,
                  ...rows.map((c) => (
                    <tr key={c.id}>
                      <td>{c.name}</td>
                      {figures(c.id, grid.cell.get(c.id)!)}
                    </tr>
                  )),
                ]
              })}
              {grid.cell.has('_none') && (
                <tr>
                  <td>Needs a category</td>
                  {figures('none', grid.cell.get('_none')!)}
                </tr>
              )}
              <tr className="em">
                <td>Total spent</td>
                {figures('expense', grid.spent)}
              </tr>
            </tbody>
          </table>
        </div>
        <p className="hint">
          Press any number to see the transactions behind it. Spending is counted in the month it happened; income in the month it was received (it funds the following month). “A month” is
          the average over the finished months.
        </p>
      </Card>
    </div>
  )
}
