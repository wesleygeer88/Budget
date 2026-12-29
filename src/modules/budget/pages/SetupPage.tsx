import { useState, type ReactNode } from 'react'
import { DateInput } from '../../../core/DateInput'
import { useConfirm, useToast } from '../../../core/feedback'
import { useSortable } from '../../../core/useSortable'
import { useBudget } from '../lib/store'
import { newId } from '../lib/id'
import { defaultData } from '../lib/defaults'
import { balancesAt, changeCategory, currentMonth, goalMonthly, newCategory, nextMonth, prevMonth } from '../lib/calc'
import { money, monthLabel } from '../lib/format'
import { parseNumber } from '../lib/utilities'
import type { AccountKind, BudgetData, Category, CategoryKind, MonthKey, PastValues } from '../lib/model'
import { StartDialog, startTitle } from '../components/StartDialog'
import { MoveDialog } from '../components/MoveDialog'
import { Card, KIND_LABEL } from '../components/ui'

export function SetupPage() {
  const { data, saveSettings } = useBudget()
  const [members, setMembers] = useState(data.settings.members.join(', '))
  const [standing, setStanding] = useState(false)
  const [countsFrom, setCountsFrom] = useState<'this' | 'next' | 'start'>('this')

  // Changing an amount must not rewrite months gone by. Before the budget starts there are none.
  const now = currentMonth()
  const started = now >= data.settings.startMonth
  const from = !started || countsFrom === 'start' ? undefined : countsFrom === 'next' ? nextMonth(now) : now > data.settings.startMonth ? now : undefined

  return (
    <div className="page">
      <h1>Setup</h1>
      <Card title="Basics">
        <div className="form-grid">
          <label>
            <span>Budget starts</span>
            <DateInput month value={data.settings.startMonth} onChange={(m) => m && saveSettings({ startMonth: m })} />
          </label>
          <label>
            <span>Who uses it</span>
            <input
              placeholder="e.g. Wes, Allie"
              value={members}
              onChange={(e) => setMembers(e.target.value)}
              onBlur={() => saveSettings({ members: members.split(',').map((s) => s.trim()).filter(Boolean) })}
            />
          </label>
        </div>
        <p className="hint">Bank balances count from the start month. Anything earlier is history only.</p>
        <button type="button" onClick={() => setStanding(true)}>
          {startTitle(data.settings.startMonth)}: where you stand
        </button>
        {standing && <StartDialog onClose={() => setStanding(false)} />}
      </Card>

      {started && (
        <div className="counts-from">
          <label>
            Changes below count from{' '}
            <select value={countsFrom} onChange={(e) => setCountsFrom(e.target.value as typeof countsFrom)}>
              <option value="this">{monthLabel(now, { month: 'long' })} (this month)</option>
              <option value="next">{monthLabel(nextMonth(now), { month: 'long' })} (next month)</option>
              <option value="start">the beginning, every month</option>
            </select>
          </label>
          <span className="hint">{countsFrom === 'start' ? 'Past months change too, and so do the bank balances.' : 'Earlier months keep the numbers they had.'}</span>
        </div>
      )}

      {(['fixed', 'semi', 'bank', 'goal', 'income'] as CategoryKind[]).map((k) => (
        <CategoryEditor key={k} kind={k} from={from} />
      ))}

      <AccountsEditor />
      <BackupCard />
    </div>
  )
}

function BackupCard() {
  const { exportAll, restore } = useBudget()
  const confirm = useConfirm()
  const toast = useToast()
  const [busy, setBusy] = useState('')
  const [problem, setProblem] = useState('')

  const attempt = async (what: string, run: () => Promise<void>) => {
    setBusy(`${what}…`)
    setProblem('')
    try {
      await run()
    } catch (e) {
      setProblem(`${what} didn't work: ${(e as Error).message}`)
    } finally {
      setBusy('')
    }
  }
  const download = async (name: string) => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(await exportAll(), null, 2)], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `${name}-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }
  /** Replace everything, after downloading what's there now, so there is always a way back. */
  const replace = (what: string, d: BudgetData) =>
    attempt(what, async () => {
      await download('budget-before-replacing')
      await restore(d)
      toast('Done. What was here before is in your downloads.')
    })

  const pick = async (f?: File) => {
    if (!f) return
    let d: BudgetData
    try {
      d = JSON.parse(await f.text()) as BudgetData
      if (d.version !== 1 || !Array.isArray(d.txns)) throw new Error()
    } catch {
      setProblem(`Couldn't restore that file: ${f.name} isn't a budget backup. Nothing was changed.`)
      return
    }
    const last = d.txns.reduce((m, t) => (t.date > m ? t.date : m), '')
    const text = (
      <>
        This replaces the whole budget, for everyone, with {f.name}: {d.txns.length} transactions{last && <>, the newest from {monthLabel(last.slice(0, 7))}</>}. What's here now is downloaded first.
      </>
    )
    if (await confirm({ title: 'Replace the budget with this backup?', text, confirm: 'Replace', danger: true })) await replace('Restoring', d)
  }
  const startOver = async () => {
    const text = 'Every transaction, category and month-end close goes, for everyone, and the budget starts with the standard categories. What\'s here now is downloaded first.'
    if (await confirm({ title: 'Start the budget over?', text, confirm: 'Start over', danger: true })) await replace('Starting over', defaultData())
  }

  return (
    <Card title="Backup">
      <p className="muted">Your data is saved online, shared by everyone who signs in. Download a copy to keep, or restore one (this replaces everything).</p>
      <div className="row-buttons">
        <button onClick={() => void attempt('Preparing the backup', () => download('budget-backup'))}>Download backup</button>
        <label className="button">
          Restore backup
          <input
            type="file"
            accept="application/json"
            hidden
            onChange={(e) => {
              void pick(e.target.files?.[0])
              e.target.value = ''
            }}
          />
        </label>
        <button className="danger" onClick={() => void startOver()}>
          Start over
        </button>
      </div>
      {busy && <p className="muted">{busy}</p>}
      {problem && <p className="neg">{problem}</p>}
    </Card>
  )
}

function CategoryEditor({ kind, from }: { kind: CategoryKind; from?: MonthKey }) {
  const { data, saveCategories, placeCategory } = useBudget()
  const toast = useToast()
  /** A bank being removed that isn't empty: where should its money go? */
  const [leaving, setLeaving] = useState<{ now: Category; gone: Category; holds: number } | null>(null)
  const all = data.categories.filter((c) => c.kind === kind)
  /** Two with the same name are easy to mix up, and one that was removed can come back with its history. */
  const twin = (c: Category) => {
    const same = all.find((x) => x.id !== c.id && x.name.trim().toLowerCase() === c.name.trim().toLowerCase() && (x.archived || all.indexOf(x) < all.indexOf(c)))
    return same && (same.archived ? `There was a “${same.name}” before. You can bring it back under Removed, below.` : `There already is a “${same.name}” here.`)
  }
  const cats = all.filter((c) => !c.archived)
  const removed = all.filter((c) => c.archived)
  const set = (c: Category, patch: Partial<Category>) => saveCategories([changeCategory(c, patch, from)])
  const setDefault = (c: Category) =>
    saveCategories([...cats.filter((x) => x.isDefault && x.id !== c.id).map((x) => changeCategory(x, { isDefault: false }, from)), changeCategory(c, { isDefault: true }, from)])
  const add = () => saveCategories([newCategory({ id: newId(), name: 'New', kind, ...(kind === 'bank' ? { needsCash: true, sharePct: 0 } : {}) }, from)])
  const remove = (c: Category) => {
    saveCategories([changeCategory(c, { archived: true }, from)])
    toast(`“${c.name}” removed`, { action: { label: 'Undo', run: () => saveCategories([c]) } })
  }
  const askRemove = (c: Category) => {
    const gone = changeCategory(c, { archived: true }, from)
    const others = data.categories.some((x) => x.id !== c.id && !x.archived && (x.kind === 'bank' || x.kind === 'goal'))
    const holds = (kind === 'bank' || kind === 'goal') && others ? (balancesAt({ ...data, categories: data.categories.map((x) => (x.id === c.id ? gone : x)) }, currentMonth()).get(c.id) ?? 0) : 0
    if (holds) setLeaving({ now: c, gone, holds })
    else remove(c)
  }
  /** Drop a row at a spot in the list (0 = first); `spot` may be between two others. */
  const place = (id: string, spot: number) => placeCategory(id, cats.find((c, i) => i > spot && c.id !== id)?.id ?? null)
  const shareTotal = cats.reduce((s, c) => s + (c.sharePct ?? 0), 0)
  const earlier = cats.flatMap((c) => (c.past ?? []).filter((p) => !p.archived).map((p) => ({ c, p }))).sort((a, b) => b.p.until.localeCompare(a.p.until))

  return (
    <Card
      title={KIND_LABEL[kind]}
      action={
        <button className="small" onClick={add}>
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
        <table className={kind === 'bank' || kind === 'goal' ? `edit blocks ${kind}` : 'edit'}>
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
              <CategoryRow key={c.id} category={c} list={cats} note={twin(c)} onPlace={place} onRename={(name) => set(c, { name })}>
                {kind === 'fixed' && <td><NumInput label={`${c.name}: monthly`} value={c.amount} onChange={(v) => set(c, { amount: v })} /></td>}
                {kind === 'semi' && (
                  <>
                    <td><NumInput label={`${c.name}: monthly budget`} value={c.amount} disabled={c.percentOfIncome != null} onChange={(v) => set(c, { amount: v })} /></td>
                    <td><NumInput label={`${c.name}: % of income`} value={c.percentOfIncome} onChange={(v) => set(c, { percentOfIncome: v })} /></td>
                  </>
                )}
                {kind === 'bank' && (
                  <>
                    <td data-label="Share %"><NumInput label={`${c.name}: share %`} value={c.sharePct} onChange={(v) => set(c, { sharePct: v })} /></td>
                    <td data-label="Full at"><NumInput label={`${c.name}: full at`} value={c.cap} onChange={(v) => set(c, { cap: v })} /></td>
                    <td data-label="Starting balance"><NumInput label={`${c.name}: starting balance`} value={c.openingBalance} onChange={(v) => set(c, { openingBalance: v })} /></td>
                    <td className="center" data-label="Cash only"><input type="checkbox" aria-label={`${c.name}: cash only`} checked={!!c.needsCash} onChange={(e) => set(c, { needsCash: e.target.checked })} /></td>
                    <td className="center" data-label="Default"><input type="radio" name="default-bank" aria-label={`${c.name}: default`} checked={!!c.isDefault} onChange={() => setDefault(c)} /></td>
                  </>
                )}
                {kind === 'goal' && (
                  <>
                    <td data-label="Target"><NumInput label={`${c.name}: target`} value={c.target} onChange={(v) => set(c, { target: v })} /></td>
                    <td data-label="From"><DateInput month aria-label={`${c.name}: from`} value={c.startMonth ?? ''} onChange={(m) => set(c, { startMonth: m || undefined })} /></td>
                    <td data-label="To"><DateInput month aria-label={`${c.name}: to`} value={c.endMonth ?? ''} onChange={(m) => set(c, { endMonth: m || undefined })} /></td>
                    <td data-label="Starting balance"><NumInput label={`${c.name}: starting balance`} value={c.openingBalance} onChange={(v) => set(c, { openingBalance: v })} /></td>
                    <td className="center" data-label="Cash only"><input type="checkbox" aria-label={`${c.name}: cash only`} checked={!!c.needsCash} onChange={(e) => set(c, { needsCash: e.target.checked })} /></td>
                    <td className="num muted" data-label="Per month">{money(goalMonthly(c, laterOf(from ?? currentMonth(), c.startMonth)))}</td>
                  </>
                )}
                <td>
                  <button className="icon" title="Remove (past months keep it)" aria-label={`Remove ${c.name}`} onClick={() => askRemove(c)}>
                    ×
                  </button>
                </td>
              </CategoryRow>
            ))}
          </tbody>
        </table>
      </div>
      <Fold title="Earlier numbers" n={earlier.length}>
        {earlier.map(({ c, p }) => (
          <li key={`${c.id} ${p.until}`}>
            <span>
              {c.name}: {pastText(kind, p)} until {monthLabel(prevMonth(p.until))}
            </span>
          </li>
        ))}
      </Fold>
      <Fold title="Removed" n={removed.length}>
        {removed.map((c) => (
          <li key={c.id}>
            <span>{c.name}</span>
            <button type="button" className="small push" aria-label={`Bring back ${c.name}`} onClick={() => set(c, { archived: false })}>
              Bring back
            </button>
          </li>
        ))}
      </Fold>
      {leaving && (
        <MoveDialog
          leaving={leaving.gone}
          {...(leaving.holds > 0 ? { from: leaving.now.id } : { to: leaving.now.id })}
          amount={Math.abs(leaving.holds)}
          onClose={() => setLeaving(null)}
          onRemove={() => remove(leaving.now)}
        />
      )}
    </Card>
  )
}

/** A category's row. Its name comes first, with a handle to drag it to another place (or the arrow keys on it). */
function CategoryRow({ category: c, list, note, onPlace, onRename, children }: { category: Category; list: Category[]; note?: string; onPlace(id: string, spot: number): void; onRename(name: string): void; children: ReactNode }) {
  const at = list.findIndex((x) => x.id === c.id)
  const { ref, mark, drag, drop } = useSortable<HTMLTableRowElement>({
    id: c.id,
    label: c.name,
    kind: `budget-${c.kind}`,
    list: list.map((x, i) => ({ id: x.id, position: i })),
    move: onPlace,
    ignore: 'input, select, button',
  })
  return (
    <tr ref={ref} {...drop} className={mark ? `drop-${mark}` : ''}>
      <td>
        <div className="named-row">
          {list.length > 1 && (
            <span
              {...drag}
              className="drag-handle"
              role="button"
              tabIndex={0}
              aria-label={`Move ${c.name}`}
              title="Drag to put it somewhere else"
              onKeyDown={(e) => {
                const to = e.key === 'ArrowUp' ? at - 1.5 : e.key === 'ArrowDown' ? at + 1.5 : null
                if (to === null) return
                e.preventDefault()
                onPlace(c.id, to)
              }}
            >
              ⋮⋮
            </span>
          )}
          <input aria-label="Name" value={c.name} onChange={(e) => onRename(e.target.value)} />
        </div>
        {note && <p className="hint neg">{note}</p>}
      </td>
      {children}
    </tr>
  )
}

const laterOf = (a: MonthKey, b?: MonthKey) => (b && b > a ? b : a)

/** "$60.00", "10% of income", "30% share" */
function pastText(kind: CategoryKind, p: PastValues): string {
  if (kind === 'bank') return `${p.sharePct ?? 0}% share${p.isDefault ? ', the default' : ''}`
  if (kind === 'goal') return `${money(p.target ?? 0)}${p.endMonth ? ` by ${monthLabel(p.endMonth)}` : ''}`
  return p.percentOfIncome != null ? `${p.percentOfIncome}% of income` : money(p.amount ?? 0)
}

/** A list that stays folded under its count; nothing at all when it's empty. */
function Fold({ title, n, children }: { title: string; n: number; children: ReactNode }) {
  if (!n) return null
  return (
    <details className="fold">
      <summary>
        {title} ({n})
      </summary>
      <ul className="plain-list">{children}</ul>
    </details>
  )
}

/** A number that saves when you leave the field. Something that isn't a number goes back to what it was. */
function NumInput({ value, onChange, disabled, label }: { value?: number; onChange: (v: number | undefined) => void; disabled?: boolean; label: string }) {
  const [typed, setTyped] = useState<string | null>(null)
  const done = () => {
    if (typed === null) return
    const v = typed.trim() === '' ? undefined : parseNumber(typed)
    if (v !== null && v !== value) onChange(v)
    setTyped(null)
  }
  return (
    <input
      inputMode="decimal"
      className="num-input"
      aria-label={label}
      disabled={disabled}
      value={typed ?? value ?? ''}
      onChange={(e) => setTyped(e.target.value.replace(/[^0-9.,-]/g, ''))}
      onBlur={done}
      onKeyDown={(e) => {
        if (e.key === 'Enter') done()
        if (e.key === 'Escape') setTyped(null)
      }}
    />
  )
}

function AccountsEditor() {
  const { data, saveAccount } = useBudget()
  const toast = useToast()
  const removed = data.accounts.filter((a) => a.archived)
  return (
    <Card title="Accounts" action={<button className="small" onClick={() => saveAccount({ id: newId(), name: 'New account', kind: 'cash' })}>+ Add</button>}>
      <p className="hint">Where money actually sits. You enter their balances at each month-end close.</p>
      <table className="edit blocks account">
        <tbody>
          {data.accounts
            .filter((a) => !a.archived)
            .map((a) => (
              <tr key={a.id}>
                <td>
                  <input aria-label="Account name" value={a.name} onChange={(e) => saveAccount({ ...a, name: e.target.value })} />
                </td>
                <td>
                  <select
                    aria-label={`${a.name}: kind`}
                    value={a.kind}
                    onChange={(e) => saveAccount({ ...a, kind: e.target.value as AccountKind })}
                  >
                    <option value="cash">Cash (checking, savings, Venmo)</option>
                    <option value="invested">Invested (stocks, BTC)</option>
                    <option value="retirement">Retirement / home equity (net worth only)</option>
                  </select>
                </td>
                <td>
                  <button
                    className="icon"
                    aria-label={`Remove ${a.name}`}
                    onClick={() => {
                      saveAccount({ ...a, archived: true })
                      toast(`“${a.name}” removed`, { action: { label: 'Undo', run: () => saveAccount(a) } })
                    }}
                  >
                    ×
                  </button>
                </td>
              </tr>
            ))}
        </tbody>
      </table>
      <Fold title="Removed" n={removed.length}>
        {removed.map((a) => (
          <li key={a.id}>
            <span>{a.name}</span>
            <button type="button" className="small push" aria-label={`Bring back ${a.name}`} onClick={() => saveAccount({ ...a, archived: false })}>
              Bring back
            </button>
          </li>
        ))}
      </Fold>
    </Card>
  )
}
