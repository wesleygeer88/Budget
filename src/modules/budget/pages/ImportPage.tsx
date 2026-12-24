import { useEffect, useMemo, useRef, useState } from 'react'
import { localDate } from '../../../core/days'
import { useToast } from '../../../core/feedback'
import { useBudget } from '../lib/store'
import { applyMapping, guessMapping, readTable, type Cell, type Mapping } from '../import/statement'
import { readLegacyWorkbook, type LegacyImport } from '../import/legacySheet'
import { findDuplicates, learnFromHistory, learnRule, matchRule } from '../lib/rules'
import { newId } from '../lib/id'
import { money, shortDate } from '../lib/format'
import type { Imported, Txn, TxnKind } from '../lib/model'
import { Card, CategorySelect } from '../components/ui'
import { ReceiptImport } from '../components/ReceiptImport'

interface Row {
  key: number
  date: string
  description: string
  amount: number
  kind: TxnKind
  categoryId: string
  include: boolean
  duplicate: boolean
  chosen: boolean
}

export function ImportPage() {
  return (
    <div className="page">
      <h1>Import</h1>
      <Card title="Receipt">
        <ReceiptImport />
      </Card>
      <Card title="Bank or card statement">
        <StatementImport />
      </Card>
      <LastImports />
      <LegacyImportCard />
    </div>
  )
}

/** Card/bank statement import. Used on the Import page and in the Import dialog. */
export function StatementImport({ bare = false, onDone }: { bare?: boolean; onDone?(): void }) {
  const { data, addTxns, deleteTxns, fetchTxns } = useBudget()
  const toast = useToast()
  const [fileName, setFileName] = useState('')
  /** Goes up after an import, for an empty file field. */
  const [round, setRound] = useState(0)
  const [table, setTable] = useState<Cell[][] | null>(null)
  const [map, setMap] = useState<Mapping | null>(null)
  const [rows, setRows] = useState<Row[]>([])
  const [who, setWho] = useState('')
  const [error, setError] = useState('')

  const headers = useMemo(
    () => (table && map ? (table[map.headerRow] ?? []).map((h, i) => `${String.fromCharCode(65 + i)}: ${String(h ?? '').slice(0, 24)}`) : []),
    [table, map],
  )

  const build = async (t: Cell[][], m: Mapping) => {
    const { rows: parsed } = applyMapping(t, m)
    const base = parsed.map((p, i) => {
      const kind: TxnKind = p.outflow > 0 ? 'expense' : 'income'
      const amount = Math.abs(p.outflow)
      const rule = matchRule(data.rules, p.description, kind)
      return { key: i, date: p.date, description: p.description, amount, kind, categoryId: rule?.categoryId ?? '', include: true, duplicate: false, chosen: false }
    })
    // Compare with what's already saved over the same dates.
    const dates = base.map((r) => r.date).filter(Boolean).sort()
    let existing: Txn[] = []
    if (dates.length) {
      try {
        existing = await fetchTxns(dates[0], dates[dates.length - 1])
      } catch {
        setError("Couldn't check for duplicates; the server didn't answer.")
      }
    }
    const dupes = findDuplicates(existing, base)
    setRows(base.map((r) => (dupes.has(r) ? { ...r, duplicate: true, include: false } : r)))
  }

  const onFile = async (f: File | undefined) => {
    setError('')
    if (!f) return
    try {
      const t = await readTable(f)
      const m = guessMapping(t)
      setFileName(f.name)
      setTable(t)
      setMap(m)
      await build(t, m)
    } catch (e) {
      setError(`Couldn't read that file: ${(e as Error).message}`)
    }
  }

  const setMapping = (patch: Partial<Mapping>) => {
    if (!table || !map) return
    const m = { ...map, ...patch }
    setMap(m)
    void build(table, m)
  }

  const patchRow = (key: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)))

  const toImport = rows.filter((r) => r.include)
  const commit = () => {
    const batchId = newId()
    let rules = data.rules
    const txns: Txn[] = toImport.map((r) => {
      if (r.chosen && r.categoryId) rules = learnRule(rules, r.description, r.categoryId, r.kind)
      return {
        id: newId(),
        date: r.date,
        amount: r.amount,
        description: r.description,
        kind: r.kind,
        categoryId: r.categoryId || undefined,
        who: who || undefined,
        source: 'import',
        batchId,
      }
    })
    addTxns(txns, rules)
    toast(`Imported ${txns.length} transactions from ${fileName}`, { seconds: 15, action: { label: 'Undo', run: () => deleteTxns(txns, true) } })
    setTable(null)
    setRows([])
    setRound((n) => n + 1)
    onDone?.()
  }

  const colSelect = (label: string, field: 'date' | 'description' | 'amount' | 'debit' | 'credit', allowNone = false) =>
    map && (
      <label>
        <span>{label}</span>
        <select value={map[field]} onChange={(e) => setMapping({ [field]: Number(e.target.value) })}>
          {allowNone && <option value={-1}>(none)</option>}
          {headers.map((h, i) => (
            <option key={i} value={i}>
              {h}
            </option>
          ))}
        </select>
      </label>
    )

  return (
    <div className={bare ? 'statement-import' : ''}>
      <p className="muted">Download a CSV or Excel file from your bank or card website and drop it here. You review everything before it's added.</p>
      <input key={round} type="file" accept=".csv,.xlsx,.xls,text/csv" onChange={(e) => onFile(e.target.files?.[0])} />
      {error && <p className="neg">{error}</p>}

      {table && map && (
        <>
          <details className="mapping" open={rows.length === 0}>
            <summary>Columns {rows.length === 0 ? '(nothing recognized, check these)' : ''}</summary>
            <div className="form-grid">
              <label>
                <span>Header row</span>
                <input type="number" min={1} value={map.headerRow + 1} onChange={(e) => setMapping({ headerRow: Math.max(0, Number(e.target.value) - 1) })} />
              </label>
              {colSelect('Date', 'date')}
              {colSelect('Description', 'description')}
              {colSelect('Amount', 'amount', true)}
              {map.amount < 0 && colSelect('Money out (debit)', 'debit', true)}
              {map.amount < 0 && colSelect('Money in (credit)', 'credit', true)}
              {map.amount >= 0 && (
                <label>
                  <span>Spending shows as</span>
                  <select value={map.negativeIsSpending ? 'neg' : 'pos'} onChange={(e) => setMapping({ negativeIsSpending: e.target.value === 'neg' })}>
                    <option value="neg">Negative numbers (most banks)</option>
                    <option value="pos">Positive numbers (most credit cards)</option>
                  </select>
                </label>
              )}
              {data.settings.members.length > 0 && (
                <label>
                  <span>Whose account</span>
                  <select value={who} onChange={(e) => setWho(e.target.value)}>
                    <option value="">Shared</option>
                    {data.settings.members.map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          </details>

          {rows.length > 0 && (
            <>
              <p className="hint">
                {rows.filter((r) => r.categoryId).length} of {rows.length} auto-categorized.{' '}
                {rows.some((r) => r.duplicate) && `${rows.filter((r) => r.duplicate).length} look like duplicates and are unchecked.`} Money coming in
                is treated as income; switch it to "refund" if it was a return.
              </p>
              <ul className="txn-list review">
                {rows.map((r) => (
                  <li key={r.key} className={`${r.include ? '' : 'off'} ${r.duplicate ? 'dupe' : ''}`}>
                    <input type="checkbox" checked={r.include} onChange={(e) => patchRow(r.key, { include: e.target.checked })} />
                    <span className="t-date">{shortDate(r.date)}</span>
                    <span className="t-desc">
                      {r.description}
                      {r.duplicate && <span className="tag">duplicate?</span>}
                    </span>
                    <span className="t-amt">
                      {r.kind === 'income' ? '+' : ''}
                      {money(r.amount)}
                    </span>
                    {r.kind === 'income' || (r.kind === 'expense' && r.amount < 0) ? (
                      <select
                        className="kind"
                        value={r.kind}
                        onChange={(e) =>
                          patchRow(r.key, e.target.value === 'income'
                            ? { kind: 'income', amount: Math.abs(r.amount), categoryId: '' }
                            : { kind: 'expense', amount: -Math.abs(r.amount), categoryId: '' })
                        }
                      >
                        <option value="income">income</option>
                        <option value="expense">refund</option>
                      </select>
                    ) : null}
                    <CategorySelect kind={r.kind} value={r.categoryId} onChange={(id) => patchRow(r.key, { categoryId: id, chosen: true })} />
                  </li>
                ))}
              </ul>
              <button className="primary" disabled={toImport.length === 0} onClick={commit}>
                Import {toImport.length} transactions
              </button>
            </>
          )}
        </>
      )}
    </div>
  )
}

/** The last few statements, to take one back that was the wrong file, also days later. */
function LastImports() {
  const { version, lastImports, takeBack } = useBudget()
  const [list, setList] = useState<Imported[]>([])
  const look = useRef(lastImports)
  look.current = lastImports
  useEffect(() => {
    let old = false
    look.current().then(
      (l) => !old && setList(l),
      () => {},
    )
    return () => {
      old = true
    }
  }, [version])
  if (!list.length) return null
  return (
    <Card title="Last imports">
      <ul className="plain-list imports">
        {list.map((i) => (
          <li key={i.id}>
            <span>
              <strong>
                {i.ids.length} transactions, {shortDate(i.first)}
                {i.last !== i.first && ` to ${shortDate(i.last)}`}
              </strong>
              <span className="muted">
                {[i.spent !== 0 && `${money(i.spent)} spent`, i.income !== 0 && `${money(i.income)} income`, `imported ${shortDate(localDate(new Date(i.at)))}${i.who ? ` by ${i.who}` : ''}`].filter(Boolean).join(' · ')}
              </span>
            </span>
            <button
              type="button"
              className="small push"
              onClick={() => {
                setList((l) => l.filter((x) => x.id !== i.id))
                takeBack(i)
              }}
            >
              Take back
            </button>
          </li>
        ))}
      </ul>
    </Card>
  )
}

function LegacyImportCard() {
  const { data, importLegacyYear } = useBudget()
  const [year, setYear] = useState(2026)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<LegacyImport | null>(null)
  const [buf, setBuf] = useState<ArrayBuffer | null>(null)
  const [useSetup, setUseSetup] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')

  const onFile = async (f: File | undefined) => {
    setError('')
    setDone('')
    if (!f) return
    try {
      const guess = f.name.match(/20\d\d/)
      const y = guess ? Number(guess[0]) : year
      setYear(y)
      const b = await f.arrayBuffer()
      setBuf(b)
      setResult(await readLegacyWorkbook(b, y, data.categories))
    } catch (e) {
      setError(`Couldn't read that file: ${(e as Error).message}`)
    }
  }

  const alreadyHasYear = !!result && data.legacyYears.includes(result.year)

  const commit = async () => {
    if (!result || !buf) return
    setBusy(true)
    setError('')
    try {
      const final = useSetup ? await readLegacyWorkbook(buf, result.year, data.categories, true) : result
      // Re-importing a year replaces that year's sheet data.
      await importLegacyYear({
        year: final.year,
        txns: final.txns,
        categories: final.categories,
        replaceCategories: useSetup,
        rules: learnFromHistory(data.rules, final.txns),
      })
      setDone(`Added ${final.txns.length} transactions from ${final.months.length} months of ${final.year}.`)
      setResult(null)
    } catch (e) {
      setError(`Couldn't import: ${(e as Error).message}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title="Old budget spreadsheet (history)">
      <p className="muted">
        Upload one of your yearly Google Sheets budgets (File → Download → .xlsx). Its spending and income show up in History and the month
        views.
      </p>
      <input type="file" accept=".xlsx" onChange={(e) => onFile(e.target.files?.[0])} />
      {error && <p className="neg">{error}</p>}
      {done && <p className="pos">{done}</p>}
      {result && (
        <div className="stack">
          <label className="inline">
            Year{' '}
            <input type="number" value={year} onChange={(e) => {
              const y = Number(e.target.value)
              setYear(y)
              setResult({ ...result, year: y, txns: result.txns.map((t) => ({ ...t, date: `${y}${t.date.slice(4)}` })) })
            }} />
          </label>
          <p>
            Found {result.txns.length} transactions in {result.months.join(', ') || 'no months'}.
            {result.warnings.map((w) => (
              <span key={w} className="neg"> {w}</span>
            ))}
          </p>
          {alreadyHasYear && <p className="hint">You already imported {result.year}; this replaces it.</p>}
          <label className="inline">
            <input type="checkbox" checked={useSetup} onChange={(e) => setUseSetup(e.target.checked)} /> Also use this sheet's amounts, bank % and
            goals as my setup
          </label>
          <button className="primary" disabled={busy} onClick={() => void commit()}>
            {busy ? 'Importing…' : `Import ${result.year}`}
          </button>
        </div>
      )}
    </Card>
  )
}
