import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { activeMonths } from '../lib/calc'
import { toCsv } from '../lib/csv'
import { money, monthLabel, today } from '../lib/format'
import type { CategoryKind, Found, Txn } from '../lib/model'
import { useBudget } from '../lib/store'
import { useCategorize } from '../lib/useCategorize'
import { Card, KIND_LABEL } from '../components/ui'
import { TxnDialog } from '../components/TxnDialog'
import { TxnRow } from '../components/TxnRows'

const PAGE = 100
const KINDS: CategoryKind[] = ['semi', 'fixed', 'bank', 'goal', 'income']

/** Every transaction there is: search them by what they say or cost, and by category, time and person. */
export function TransactionsPage() {
  const { data, version, search, deleteTxns } = useBudget()
  const [params, setParams] = useSearchParams()
  const [typed, setTyped] = useState(params.get('q') ?? '')
  const [found, setFound] = useState<Found | null>(null)
  const [problem, setProblem] = useState(false)
  const [limit, setLimit] = useState(PAGE)
  const [editing, setEditing] = useState<Txn | null>(null)

  const [category, when, who, q] = ['category', 'when', 'who', 'q'].map((k) => params.get(k) ?? '')
  const set = useCallback(
    (key: string, value: string) =>
      setParams(
        (p) => {
          if (value) p.set(key, value)
          else p.delete(key)
          return p
        },
        { replace: true },
      ),
    [setParams],
  )
  // Search once typing pauses. A link to this page can also bring the words with it.
  useEffect(() => {
    if (typed.trim() === q) return
    const timer = setTimeout(() => set('q', typed.trim()), 250)
    return () => clearTimeout(timer)
  }, [typed, q, set])

  const asked = useMemo(() => {
    const p = new URLSearchParams()
    for (const [k, v] of Object.entries({ q, category, when, who })) if (v) p.set(k, v)
    return p.toString()
  }, [q, category, when, who])
  useEffect(() => setLimit(PAGE), [asked])

  // Look again when something was saved, here or by the other person (`search` itself is new on every change).
  const look = useRef(search)
  look.current = search
  useEffect(() => {
    let old = false
    look.current(new URLSearchParams(`${asked}&limit=${limit}`)).then(
      (f) => {
        if (old) return
        setFound(f)
        setProblem(false)
      },
      () => !old && setProblem(true),
    )
    return () => {
      old = true
    }
  }, [asked, limit, version])

  const total = (found?.months ?? []).reduce((s, m) => ({ count: s.count + m.count, spent: s.spent + m.spent, income: s.income + m.income }), { count: 0, spent: 0, income: 0 })
  const groups = (found?.months ?? []).map((m) => ({ ...m, txns: found!.txns.filter((t) => t.date.startsWith(m.month)) })).filter((g) => g.txns.length)
  /** Show a change here at once; what the server answers next replaces it. */
  const patch = (change: (l: Txn[]) => Txn[]) => setFound((f) => f && { ...f, txns: change(f.txns) })
  const inCategory = (ids: string[], id: string) => patch((l) => l.map((y) => (ids.includes(y.id) ? { ...y, categoryId: id } : y)))
  const categorize = useCategorize(found?.txns ?? [], (done, id) => inCategory(done.map((t) => t.id), id))

  const months = [...new Set([...activeMonths(data.totals), ...(when.length === 7 ? [when] : [])])].sort().reverse()
  const years = [...new Set([...months.map((m) => m.slice(0, 4)), ...(when.length === 4 ? [when] : [])])].sort().reverse()

  const download = async () => {
    const all = await search(new URLSearchParams(`${asked}&limit=100000`))
    const url = URL.createObjectURL(new Blob([toCsv(all.txns, data.categories)], { type: 'text/csv' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `transactions-${today()}.csv`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }

  return (
    <div className="page">
      <div className="month-nav">
        <h1>Transactions</h1>
        <button disabled={!total.count} title="Save this list as a file for a spreadsheet" onClick={() => void download().catch(() => setProblem(true))}>
          Download
        </button>
      </div>
      <div className="find">
        <input type="search" aria-label="Search transactions" placeholder="Search: a store, an amount, a category…" value={typed} onChange={(e) => setTyped(e.target.value)} />
        <select aria-label="Category" value={category} onChange={(e) => set('category', e.target.value)}>
          <option value="">Any category</option>
          <option value="expense">Everything spent</option>
          <option value="income">All income</option>
          <option value="none">Needs a category</option>
          {KINDS.map((k) => (
            <optgroup key={k} label={KIND_LABEL[k]}>
              {data.categories
                .filter((c) => c.kind === k)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.archived ? ' (removed)' : ''}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
        <select aria-label="When" value={when} onChange={(e) => set('when', e.target.value)}>
          <option value="">Any time</option>
          {years.map((y) => (
            <optgroup key={y} label={y}>
              <option value={y}>All of {y}</option>
              {months
                .filter((m) => m.startsWith(y))
                .map((m) => (
                  <option key={m} value={m}>
                    {monthLabel(m)}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
        {data.settings.members.length > 0 && (
          <select aria-label="Who" value={who} onChange={(e) => set('who', e.target.value)}>
            <option value="">Anyone</option>
            {data.settings.members.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        )}
      </div>

      {problem && <p className="neg">Couldn't look that up: the server didn't answer. It tries again when you change something.</p>}
      {!found ? (
        !problem && <p className="muted">Loading…</p>
      ) : (
        <>
          <p className="found" role="status">
            {total.count > 0 ? (
              `${total.count} ${total.count === 1 ? 'transaction' : 'transactions'}`
            ) : asked ? (
              'Nothing found.'
            ) : (
              <>
                No transactions yet. Add what you spend on <Link to="/budget/month">Month</Link>, or <Link to="/budget/import">import</Link> a statement from your bank.
              </>
            )}
            {(total.spent !== 0 || (total.count > 0 && total.income === 0)) && (
              <>
                {' · '}
                <strong>{money(total.spent)}</strong> spent
              </>
            )}
            {total.income !== 0 && (
              <>
                {' · '}
                <strong className="pos">{money(total.income)}</strong> income
              </>
            )}
          </p>
          {groups.map((g) => (
            <Card
              key={g.month}
              title={monthLabel(g.month)}
              action={
                <span className="muted">
                  {[g.spent !== 0 && `${money(g.spent)} spent`, g.income !== 0 && `${money(g.income)} income`].filter(Boolean).join(' · ')}
                </span>
              }
            >
              <ul className="txn-list">
                {g.txns.map((t) => (
                  <TxnRow
                    key={t.id}
                    txn={t}
                    onEdit={setEditing}
                    onCategory={(x, id) => {
                      inCategory([x.id], id)
                      categorize(x, id)
                    }}
                    onDelete={(x) => {
                      patch((l) => l.filter((y) => y.id !== x.id))
                      deleteTxns([x])
                    }}
                  />
                ))}
              </ul>
            </Card>
          ))}
          {found.txns.length < total.count && (
            <button onClick={() => setLimit((n) => n + 4 * PAGE)}>
              Show more ({total.count - found.txns.length} left)
            </button>
          )}
        </>
      )}
      {editing && (
        <TxnDialog
          txn={editing}
          onClose={() => setEditing(null)}
          onSaved={(saved, before) =>
            patch((l) => {
              const was = (t: Txn) => before.some((b) => b.id === t.id)
              const others = l.filter((t) => !was(t))
              const at = l.findIndex(was)
              return [...others.slice(0, at), ...saved, ...others.slice(at)]
            })
          }
        />
      )}
    </div>
  )
}
