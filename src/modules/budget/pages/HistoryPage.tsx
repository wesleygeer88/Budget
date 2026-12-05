import { useMemo, useState } from 'react'
import { useBudget } from '../lib/store'
import { monthOf } from '../lib/calc'
import { money0 } from '../lib/format'
import type { CategoryKind } from '../lib/model'
import { Card, KIND_LABEL } from '../components/ui'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const GROUPS: CategoryKind[] = ['fixed', 'semi', 'bank', 'goal']

/** Year at a glance: spending per category per month, income, and what was left. */
export function HistoryPage() {
  const { data } = useBudget()
  const years = useMemo(() => [...new Set(data.txns.map((t) => Number(t.date.slice(0, 4))))].sort((a, b) => b - a), [data.txns])
  const [year, setYear] = useState<number | undefined>(years[0])
  const y = year ?? years[0]

  const grid = useMemo(() => {
    const cell = new Map<string, number[]>()
    const income = Array(12).fill(0)
    const spent = Array(12).fill(0)
    for (const t of data.txns) {
      if (!t.date.startsWith(String(y))) continue
      const mi = Number(monthOf(t.date).slice(5)) - 1
      if (t.kind === 'income') {
        income[mi] += t.amount
        continue
      }
      spent[mi] += t.amount
      const key = t.categoryId ?? '_none'
      const row = cell.get(key) ?? Array(12).fill(0)
      row[mi] += t.amount
      cell.set(key, row)
    }
    return { cell, income, spent }
  }, [data.txns, y])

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
  const rowsFor = (kind: CategoryKind) =>
    data.categories
      .filter((c) => c.kind === kind && grid.cell.has(c.id))
      .sort((a, b) => sum(grid.cell.get(b.id)!) - sum(grid.cell.get(a.id)!))

  return (
    <div className="page">
      <div className="month-nav">
        <h1>History</h1>
        <select value={y} onChange={(e) => setYear(Number(e.target.value))}>
          {years.map((yr) => (
            <option key={yr}>{yr}</option>
          ))}
        </select>
      </div>
      <Card>
        <div className="scroll-x">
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
              </tr>
            </thead>
            <tbody>
              <tr className="em">
                <td>Income received</td>
                {grid.income.map((v, i) => (
                  <td key={i} className="num">
                    {v ? money0(v) : ''}
                  </td>
                ))}
                <td className="num">{money0(sum(grid.income))}</td>
              </tr>
              {GROUPS.map((k) => {
                const rows = rowsFor(k)
                if (!rows.length) return null
                return [
                  <tr key={k} className="group">
                    <td colSpan={14}>{KIND_LABEL[k]}</td>
                  </tr>,
                  ...rows.map((c) => {
                    const r = grid.cell.get(c.id)!
                    return (
                      <tr key={c.id}>
                        <td>{c.name}</td>
                        {r.map((v, i) => (
                          <td key={i} className="num">
                            {v ? money0(v) : ''}
                          </td>
                        ))}
                        <td className="num">{money0(sum(r))}</td>
                      </tr>
                    )
                  }),
                ]
              })}
              {grid.cell.has('_none') && (
                <tr>
                  <td>Uncategorized</td>
                  {grid.cell.get('_none')!.map((v, i) => (
                    <td key={i} className="num">
                      {v ? money0(v) : ''}
                    </td>
                  ))}
                  <td className="num">{money0(sum(grid.cell.get('_none')!))}</td>
                </tr>
              )}
              <tr className="em">
                <td>Total spent</td>
                {grid.spent.map((v, i) => (
                  <td key={i} className="num">
                    {v ? money0(v) : ''}
                  </td>
                ))}
                <td className="num">{money0(sum(grid.spent))}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="hint">Spending is counted in the month it happened; income in the month it was received (it funds the following month).</p>
      </Card>
    </div>
  )
}
