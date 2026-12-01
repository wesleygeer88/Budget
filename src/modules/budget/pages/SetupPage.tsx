import { useState } from 'react'
import { useBudget } from '../lib/store'
import { newId } from '../lib/id'
import { defaultData } from '../lib/defaults'
import { goalMonthly } from '../lib/calc'
import { money } from '../lib/format'
import type { AccountKind, BudgetData, Category, CategoryKind } from '../lib/model'
import { Card, KIND_LABEL } from '../components/ui'

const num = (v: string) => (v.trim() === '' ? undefined : Number(v))

export function SetupPage() {
  const { data, update, replaceAll } = useBudget()
  const [members, setMembers] = useState(data.settings.members.join(', '))
  const [confirmReset, setConfirmReset] = useState(false)
  const [restoreError, setRestoreError] = useState('')

  const setSettings = (patch: Partial<BudgetData['settings']>) => update((d) => ({ ...d, settings: { ...d.settings, ...patch } }))

  const exportJson = async () => {
    const filename = `budget-backup-${new Date().toISOString().slice(0, 10)}.json`
    const json = JSON.stringify(data, null, 2)
    // Inside a claude.ai artifact, files go through the viewer's download prompt.
    const dl = (await window.claude?.use('downloads').catch(() => null)) as { save(r: { filename: string; data: string }): Promise<unknown> } | null | undefined
    if (dl) {
      await dl.save({ filename, data: json }).catch(() => undefined)
      return
    }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
    a.download = filename
    a.click()
    URL.revokeObjectURL(a.href)
  }
  const importJson = async (f?: File) => {
    if (!f) return
    try {
      const parsed = JSON.parse(await f.text()) as BudgetData
      if (parsed.version !== 1 || !Array.isArray(parsed.txns)) throw new Error('not a budget backup')
      replaceAll(parsed)
      setRestoreError('')
    } catch (e) {
      setRestoreError(`Couldn't restore that file: ${(e as Error).message}`)
    }
  }

  return (
    <div className="page">
      <h1>Setup</h1>
      <Card title="Basics">
        <div className="form-grid">
          <label>
            <span>Budget starts</span>
            <input type="month" value={data.settings.startMonth} onChange={(e) => e.target.value && setSettings({ startMonth: e.target.value })} />
          </label>
          <label>
            <span>Who uses it</span>
            <input
              placeholder="e.g. Wes, Allie"
              value={members}
              onChange={(e) => setMembers(e.target.value)}
              onBlur={() => setSettings({ members: members.split(',').map((s) => s.trim()).filter(Boolean) })}
            />
          </label>
        </div>
        <p className="hint">Bank balances count from the start month. Anything earlier is history only.</p>
      </Card>

      {(['fixed', 'semi', 'bank', 'goal', 'income'] as CategoryKind[]).map((k) => (
        <CategoryEditor key={k} kind={k} />
      ))}

      <AccountsEditor />

      <Card title="Backup">
        <p className="muted">Your data is saved in this browser for now. Download a backup now and then.</p>
        <div className="row-buttons">
          <button onClick={exportJson}>Download backup</button>
          <label className="button">
            Restore backup
            <input type="file" accept="application/json" hidden onChange={(e) => importJson(e.target.files?.[0])} />
          </label>
          {confirmReset ? (
            <>
              <button
                className="danger"
                onClick={() => {
                  replaceAll(defaultData())
                  setConfirmReset(false)
                }}
              >
                Yes, erase everything
              </button>
              <button onClick={() => setConfirmReset(false)}>Keep my data</button>
            </>
          ) : (
            <button className="danger" onClick={() => setConfirmReset(true)}>
              Start over
            </button>
          )}
        </div>
        {restoreError && <p className="neg">{restoreError}</p>}
      </Card>
    </div>
  )
}

function CategoryEditor({ kind }: { kind: CategoryKind }) {
  const { data, upsertCategory } = useBudget()
  const cats = data.categories.filter((c) => c.kind === kind && !c.archived)
  const set = (c: Category, patch: Partial<Category>) => upsertCategory({ ...c, ...patch })
  const shareTotal = cats.reduce((s, c) => s + (c.sharePct ?? 0), 0)

  return (
    <Card
      title={KIND_LABEL[kind]}
      action={
        <button className="small" onClick={() => upsertCategory({ id: newId(), name: 'New', kind, ...(kind === 'bank' ? { needsCash: true, sharePct: 0 } : {}) })}>
          + Add
        </button>
      }
    >
      {kind === 'bank' && (
        <p className={`hint ${shareTotal > 100 ? 'neg' : ''}`}>
          Shares add up to {shareTotal}%. {shareTotal < 100 && `The other ${Math.round((100 - shareTotal) * 10) / 10}% goes to the default bank.`}
          {shareTotal > 100 && ' That is more than 100%.'}
        </p>
      )}
      <div className="scroll-x">
        <table className="edit">
          <thead>
            <tr>
              <th>Name</th>
              {kind === 'fixed' && <th>Monthly</th>}
              {kind === 'semi' && (
                <>
                  <th>Monthly budget</th>
                  <th>or % of income</th>
                </>
              )}
              {kind === 'bank' && (
                <>
                  <th>Share %</th>
                  <th>Full at</th>
                  <th>Starting balance</th>
                  <th title="Must be held in cash">Cash only</th>
                  <th title="Gets the unassigned share and any under/overspend">Default</th>
                </>
              )}
              {kind === 'goal' && (
                <>
                  <th>Target</th>
                  <th>From</th>
                  <th>To</th>
                  <th>Starting balance</th>
                  <th>Cash only</th>
                  <th>Per month</th>
                </>
              )}
              <th />
            </tr>
          </thead>
          <tbody>
            {cats.map((c) => (
              <tr key={c.id}>
                <td>
                  <input value={c.name} onChange={(e) => set(c, { name: e.target.value })} />
                </td>
                {kind === 'fixed' && <td><NumInput value={c.amount} onChange={(v) => set(c, { amount: v })} /></td>}
                {kind === 'semi' && (
                  <>
                    <td><NumInput value={c.amount} disabled={c.percentOfIncome != null} onChange={(v) => set(c, { amount: v })} /></td>
                    <td><NumInput value={c.percentOfIncome} onChange={(v) => set(c, { percentOfIncome: v })} /></td>
                  </>
                )}
                {kind === 'bank' && (
                  <>
                    <td><NumInput value={c.sharePct} onChange={(v) => set(c, { sharePct: v })} /></td>
                    <td><NumInput value={c.cap} onChange={(v) => set(c, { cap: v })} /></td>
                    <td><NumInput value={c.openingBalance} onChange={(v) => set(c, { openingBalance: v })} /></td>
                    <td className="center"><input type="checkbox" checked={!!c.needsCash} onChange={(e) => set(c, { needsCash: e.target.checked })} /></td>
                    <td className="center"><input type="radio" name="default-bank" checked={!!c.isDefault} onChange={() => set(c, { isDefault: true })} /></td>
                  </>
                )}
                {kind === 'goal' && (
                  <>
                    <td><NumInput value={c.target} onChange={(v) => set(c, { target: v })} /></td>
                    <td><input type="month" value={c.startMonth ?? ''} onChange={(e) => set(c, { startMonth: e.target.value || undefined })} /></td>
                    <td><input type="month" value={c.endMonth ?? ''} onChange={(e) => set(c, { endMonth: e.target.value || undefined })} /></td>
                    <td><NumInput value={c.openingBalance} onChange={(v) => set(c, { openingBalance: v })} /></td>
                    <td className="center"><input type="checkbox" checked={!!c.needsCash} onChange={(e) => set(c, { needsCash: e.target.checked })} /></td>
                    <td className="num muted">{money(goalMonthly(c))}</td>
                  </>
                )}
                <td>
                  <button className="icon" title="Remove (past transactions keep it)" onClick={() => set(c, { archived: true })}>
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  )
}

function NumInput({ value, onChange, disabled }: { value?: number; onChange: (v: number | undefined) => void; disabled?: boolean }) {
  const [text, setText] = useState(value == null ? '' : String(value))
  return (
    <input
      inputMode="decimal"
      className="num-input"
      disabled={disabled}
      value={text}
      onChange={(e) => setText(e.target.value.replace(/[^0-9.-]/g, ''))}
      onBlur={() => onChange(num(text))}
    />
  )
}

function AccountsEditor() {
  const { data, update } = useBudget()
  const setAccounts = (fn: (a: BudgetData['accounts']) => BudgetData['accounts']) => update((d) => ({ ...d, accounts: fn(d.accounts) }))
  return (
    <Card title="Accounts" action={<button className="small" onClick={() => setAccounts((a) => [...a, { id: newId(), name: 'New account', kind: 'cash' }])}>+ Add</button>}>
      <p className="hint">Where money actually sits. You enter their balances at each month-end close.</p>
      <table className="edit">
        <tbody>
          {data.accounts
            .filter((a) => !a.archived)
            .map((a) => (
              <tr key={a.id}>
                <td>
                  <input value={a.name} onChange={(e) => setAccounts((all) => all.map((x) => (x.id === a.id ? { ...x, name: e.target.value } : x)))} />
                </td>
                <td>
                  <select
                    value={a.kind}
                    onChange={(e) => setAccounts((all) => all.map((x) => (x.id === a.id ? { ...x, kind: e.target.value as AccountKind } : x)))}
                  >
                    <option value="cash">Cash (checking, savings, Venmo)</option>
                    <option value="invested">Invested (stocks, BTC)</option>
                    <option value="retirement">Retirement / home equity (net worth only)</option>
                  </select>
                </td>
                <td>
                  <button className="icon" onClick={() => setAccounts((all) => all.map((x) => (x.id === a.id ? { ...x, archived: true } : x)))}>
                    ×
                  </button>
                </td>
              </tr>
            ))}
        </tbody>
      </table>
    </Card>
  )
}
