import { useMemo, useRef, useState } from 'react'
import { DateInput } from '../../../core/DateInput'
import { useBudget } from '../lib/store'
import { defaultWho } from '../lib/who'
import { isPdf, prepareReceipt, readReceipt, splitTotal, type ReceiptRead } from '../import/receipt'
import { learnRule, matchRule } from '../lib/rules'
import { newSplitId, wholePurchases } from '../lib/split'
import { newId } from '../lib/id'
import { money, shortDate, today } from '../lib/format'
import type { Txn } from '../lib/model'
import { parseAmount } from '../lib/utilities'
import { AmountInput } from './AmountInput'
import { CategorySelect, catName } from './ui'

interface Item {
  name: string
  amount: number
  categoryId: string
}

const shiftDate = (d: string, days: number) => {
  const [y, m, day] = d.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, day + days))
  return t.toISOString().slice(0, 10)
}

/**
 * Snap or pick a receipt (a phone photo, or a PDF), have it read, check what it found, and add it.
 * A receipt from a store that sells mixed things can be split across categories by its items.
 */
export function ReceiptImport({ onDone }: { onDone?: (msg: string) => void }) {
  const { data, addTxns, fetchTxns } = useBudget()
  const input = useRef<HTMLInputElement>(null)
  const [stage, setStage] = useState<'pick' | 'reading' | 'review'>('pick')
  const [preview, setPreview] = useState<{ url?: string; pdf: boolean } | null>(null)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  const [read, setRead] = useState<ReceiptRead | null>(null)

  const [merchant, setMerchant] = useState('')
  const [date, setDate] = useState('')
  const [amount, setAmount] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [chose, setChose] = useState(false)
  const [who, setWho] = useState(() => defaultWho(data))
  const [items, setItems] = useState<Item[]>([])
  const [split, setSplit] = useState(false)
  const [maybeDupe, setMaybeDupe] = useState<Txn | null>(null)

  const reset = () => {
    setStage('pick')
    setPreview(null)
    setRead(null)
    setError('')
    setMaybeDupe(null)
    if (input.current) input.current.value = ''
  }

  const checkDuplicate = async (d: string, amt: number) => {
    setMaybeDupe(null)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !amt) return
    try {
      const near = await fetchTxns(shiftDate(d, -4), shiftDate(d, 4))
      setMaybeDupe([...near, ...wholePurchases(near)].find((t) => t.kind === 'expense' && Math.abs(t.amount - amt) < 0.005) ?? null)
    } catch {
      // Not being able to check isn't a reason to stop.
    }
  }

  const onFile = async (f: File | undefined) => {
    setError('')
    setDone('')
    if (!f) return
    setStage('reading')
    setPreview({ pdf: isPdf(f) })
    try {
      const prepared = await prepareReceipt(f)
      setPreview({ url: prepared.preview, pdf: isPdf(f) })
      const r = await readReceipt(prepared.file)
      if (!r.isReceipt) throw new Error("That doesn't look like a receipt. Try another photo.")
      const rule = matchRule(data.rules, r.merchant, 'expense')
      const main = rule?.categoryId ?? r.categoryId ?? ''
      const total = r.total ?? r.items.reduce((a, i) => a + i.amount, 0)
      const d = r.date ?? today()
      setRead(r)
      setMerchant(r.merchant)
      setDate(d)
      setAmount(total ? total.toFixed(2) : '')
      setCategoryId(main)
      setChose(false)
      const its = r.items.map((i) => ({ name: i.name, amount: i.amount, categoryId: i.categoryId ?? main }))
      setItems(its)
      setSplit(new Set(its.map((i) => i.categoryId || main)).size > 1)
      setStage('review')
      void checkDuplicate(d, total)
    } catch (e) {
      setError((e as Error).message)
      setStage('pick')
    }
  }

  const value = parseAmount(amount) ?? 0
  const valid = value !== 0 && /^\d{4}-\d{2}-\d{2}$/.test(date)

  const parts = useMemo(
    () => (split && valid ? splitTotal(value, items, categoryId) : [{ categoryId, amount: value }]),
    [split, valid, value, items, categoryId],
  )

  const save = () => {
    if (!valid) return
    const description = merchant.trim() || 'Receipt'
    const batchId = parts.length > 1 ? newSplitId() : newId()
    const txns: Txn[] = parts.map((p) => ({
      id: newId(),
      date,
      amount: Math.round(p.amount * 100) / 100,
      description,
      kind: 'expense',
      categoryId: p.categoryId || undefined,
      who: who || undefined,
      source: 'import',
      batchId,
    }))
    // Remember the store's category when the whole receipt went to one (picked or confirmed) category.
    const rules = parts.length === 1 && categoryId && merchant.trim() ? learnRule(data.rules, merchant, categoryId, 'expense') : undefined
    addTxns(txns, rules)
    const msg =
      txns.length === 1
        ? `Added ${money(value)} at ${description} on ${shortDate(date)}.`
        : `Added ${money(value)} at ${description}, split into ${txns.length} categories.`
    setDone(msg)
    onDone?.(msg)
    reset()
  }

  const itemSum = items.reduce((a, i) => a + i.amount, 0)
  const canSplit = items.length > 1

  return (
    <div className="receipt">
      {stage === 'pick' && (
        <>
          <p className="muted">Take a photo of a paper receipt, or pick a photo or PDF. It reads the store, date, total and items, and you check them before anything is added.</p>
          <label className="file-pick primary">
            <input ref={input} type="file" accept="image/*,application/pdf,.pdf" onChange={(e) => void onFile(e.target.files?.[0])} />
            Choose receipt photo or PDF
          </label>
          {error && <p className="neg">{error}</p>}
          {done && <p className="pos">{done}</p>}
        </>
      )}

      {stage === 'reading' && (
        <div className="receipt-reading">
          {preview?.url && <img src={preview.url} alt="" className="receipt-thumb" />}
          <p className="muted">Reading {preview?.pdf ? 'the PDF' : 'the receipt'}… this takes a few seconds.</p>
        </div>
      )}

      {stage === 'review' && read && (
        <div className="receipt-review">
          {preview?.url && (
            <a href={preview.url} target="_blank" rel="noreferrer" className="receipt-thumb-link">
              <img src={preview.url} alt="The receipt" className="receipt-thumb" />
            </a>
          )}
          <div className="stack">
            <div className="form-grid">
              <label>
                <span>Store</span>
                <input value={merchant} onChange={(e) => setMerchant(e.target.value)} />
              </label>
              <label>
                <span>Date</span>
                <DateInput
                  value={date}
                  onChange={(d) => {
                    setDate(d)
                    void checkDuplicate(d, value)
                  }}
                />
              </label>
              <label>
                <span>Total paid</span>
                <AmountInput aria-label="Total paid" value={amount} onChange={setAmount} onBlur={() => void checkDuplicate(date, value)} />
              </label>
              {data.settings.members.length > 0 && (
                <label>
                  <span>Who</span>
                  <select value={who} onChange={(e) => setWho(e.target.value)}>
                    {data.settings.members.map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                <span>{split ? 'Anything not split goes to' : 'Category'}</span>
                <CategorySelect value={categoryId} onChange={(id) => {
                  setCategoryId(id)
                  setChose(true)
                }} />
              </label>
            </div>
            {!chose && categoryId && <p className="hint">Category suggested; change it if it's wrong and it'll remember this store.</p>}
            {read.tax !== null && <p className="hint">Includes {money(read.tax)} tax.{read.payment ? ` Paid with ${read.payment}.` : ''}</p>}
            {read.notes && <p className="hint">{read.notes}</p>}
            {maybeDupe && (
              <p className="warn-box">
                Already added? {maybeDupe.description} on {shortDate(maybeDupe.date)} for {money(maybeDupe.amount)}
                {maybeDupe.categoryId ? ` (${catName(data.categories, maybeDupe.categoryId)})` : ''} is in the budget. If that's this purchase, skip
                this receipt or delete that one.
              </p>
            )}

            {canSplit && (
              <label className="inline">
                <input type="checkbox" checked={split} onChange={(e) => setSplit(e.target.checked)} /> Split across categories by item
              </label>
            )}
            {items.length > 0 && (
              <details open={split}>
                <summary>
                  {items.length} item{items.length === 1 ? '' : 's'} ({money(itemSum)} before tax and discounts)
                </summary>
                <ul className="txn-list review receipt-items">
                  {items.map((it, i) => (
                    <li key={i}>
                      <span className="t-desc">{it.name}</span>
                      <span className="t-amt">{money(it.amount)}</span>
                      {split && (
                        <CategorySelect value={it.categoryId} onChange={(id) => setItems((l) => l.map((x, j) => (j === i ? { ...x, categoryId: id } : x)))} />
                      )}
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {split && parts.length > 1 && (
              <p className="hint">
                Adds {parts.length} entries: {parts.map((p) => `${catName(data.categories, p.categoryId)} ${money(p.amount)}`).join(', ')}. Tax and
                discounts are shared out by item.
              </p>
            )}

            <div className="row2">
              <button type="button" className="ghost" onClick={reset}>
                Start over
              </button>
              <button type="button" className="primary" disabled={!valid} onClick={save}>
                {maybeDupe ? 'Add anyway' : `Add ${valid ? money(value) : ''}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
