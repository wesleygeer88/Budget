import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useToast } from '../../../core/feedback'
import { api } from '../../../core/server'
import { useServerCopy } from '../../../core/useServerCopy'
import type { Account, BudgetData, BudgetSettings, Category, Ledger, MonthClose, MonthKey, Rule, Txn } from './model'
import { defaultData } from './defaults'
import { learnRule } from './rules'
import { addToTotals, monthOf } from './calc'
import { monthLabel } from './format'

/**
 * Budget data lives on the server (/api/budget, one database row per transaction, category, account...).
 * The app keeps settings, categories, accounts, rules, closes and monthly totals loaded (see useServerCopy),
 * and loads transactions a month at a time. Changes show at once and are sent as small writes.
 */

export interface LegacyYearImport {
  year: number
  txns: Txn[]
  categories: Category[]
  /** Use the sheet's categories as the whole setup (others get archived). */
  replaceCategories: boolean
  rules: Rule[]
}

export interface BudgetStore {
  data: Ledger
  /** Transactions in a date range (inclusive), straight from the server. */
  fetchTxns(from: string, to: string): Promise<Txn[]>
  addTxns(txns: Txn[], rules?: Rule[]): void
  deleteTxns(ids: string[]): void
  /** Set a transaction's category and remember it for similar descriptions. */
  categorize(id: string, categoryId: string): void
  upsertCategory(c: Category): void
  saveAccount(a: Account): void
  saveSettings(patch: Partial<BudgetSettings>): void
  saveClose(c: MonthClose): void
  importLegacyYear(i: LegacyYearImport): Promise<void>
  /** Everything in one object (the backup file). */
  exportAll(): Promise<BudgetData>
  /** Replace everything with a backup (or a fresh setup). */
  restore(d: BudgetData): Promise<void>
  /** @internal month cache used by useMonthTxns */
  months: Record<MonthKey, Txn[]>
  /** @internal */
  watchMonth(m: MonthKey): () => void
}

const Ctx = createContext<BudgetStore | null>(null)

const call = <T = { version?: number }>(method: string, path: string, body?: unknown) => api<T>(method, `/budget${path}`, body)

type Books = Ledger & { version: number; ready: boolean }
const EMPTY: Books = {
  version: 0,
  ready: false,
  settings: { startMonth: '', members: [] },
  categories: [],
  accounts: [],
  closes: [],
  rules: [],
  totals: [],
  legacyYears: [],
}

/** Rules in `next` that are new or changed compared to `prev`. */
function changedRules(prev: Rule[], next: Rule[]): Rule[] {
  const have = new Map(prev.map((r) => [`${r.kind}|${r.pattern}`, r.categoryId]))
  return next.filter((r) => have.get(`${r.kind}|${r.pattern}`) !== r.categoryId)
}

const sortTxns = (l: Txn[]) => [...l].sort((a, b) => a.date.localeCompare(b.date))

export function BudgetProvider({ children }: { children: ReactNode }) {
  const [months, setMonths] = useState<Record<MonthKey, Txn[]>>({})
  const watched = useRef(new Map<MonthKey, number>())
  const timers = useRef(new Map<string, { timer: ReturnType<typeof setTimeout>; go: () => void; release: () => void }>())
  const toast = useToast()

  const loadMonth = useCallback(async (m: MonthKey) => (await call<{ txns: Txn[] }>('GET', `/txns?month=${m}`)).txns, [])

  const { data, setData, status, send, hold, reload } = useServerCopy<Books>('/budget', EMPTY, async (b) => {
    // A brand-new budget: start from the default setup.
    if (!b.ready) return send('POST', '/restore', { data: defaultData(), onlyIfEmpty: true }, { reload: true })
    try {
      setMonths(Object.fromEntries(await Promise.all([...watched.current.keys()].map(async (m) => [m, await loadMonth(m)] as const))))
    } catch {
      /* ConnectionBar shows it */
    }
  })

  /** Typing in a field saves once it pauses, not on every keystroke. */
  const later = useCallback(
    (key: string, run: () => void) => {
      const before = timers.current.get(key)
      if (before) clearTimeout(before.timer)
      const release = before?.release ?? hold()
      const go = () => {
        timers.current.delete(key)
        run()
        release()
      }
      timers.current.set(key, { timer: setTimeout(go, 500), go, release })
    },
    [hold],
  )

  useEffect(() => {
    // Send anything still waiting before the page closes.
    const flush = () => {
      for (const { timer, go } of [...timers.current.values()]) {
        clearTimeout(timer)
        go()
      }
    }
    window.addEventListener('pagehide', flush)
    return () => {
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [])

  const store = useMemo<BudgetStore>(() => {
    const editMonths = (fn: (l: Txn[], m: MonthKey) => Txn[]) =>
      setMonths((all) => Object.fromEntries(Object.entries(all).map(([m, l]) => [m, fn(l, m)])))
    const setRules = (rules: Rule[]) => setData((d) => ({ ...d, rules }))
    // Totals change with these, so load the books again once they're saved.
    const andTotals = { reload: true }
    return {
      data,
      months,
      watchMonth: (m) => {
        const w = watched.current
        w.set(m, (w.get(m) ?? 0) + 1)
        if (!(m in months))
          loadMonth(m).then(
            (l) => setMonths((all) => ({ ...all, [m]: l })),
            () => {},
          )
        return () => {
          const n = (w.get(m) ?? 1) - 1
          if (n) w.set(m, n)
          else w.delete(m)
        }
      },
      fetchTxns: async (from, to) => (await call<{ txns: Txn[] }>('GET', `/txns?from=${from}&to=${to}`)).txns,
      addTxns: (txns, rules) => {
        editMonths((l, m) => {
          const add = txns.filter((t) => monthOf(t.date) === m)
          return add.length ? sortTxns([...l, ...add]) : l
        })
        // Count them into the figures right away; the server's totals replace these once it answers.
        setData((d) => ({ ...d, totals: addToTotals(d.totals, txns) }))
        const newRules = rules ? changedRules(data.rules, rules) : []
        if (rules) setRules(rules)
        send('POST', '/txns', { txns, rules: newRules }, andTotals)
      },
      deleteTxns: (ids) => {
        const s = new Set(ids)
        editMonths((l) => (l.some((t) => s.has(t.id)) ? l.filter((t) => !s.has(t.id)) : l))
        send('POST', '/txns/delete', { ids }, andTotals)
      },
      categorize: (id, categoryId) => {
        const t = Object.values(months)
          .flat()
          .find((x) => x.id === id)
        editMonths((l) => (l.some((x) => x.id === id) ? l.map((x) => (x.id === id ? { ...x, categoryId } : x)) : l))
        const rules = t ? learnRule(data.rules, t.description, categoryId, t.kind) : data.rules
        setRules(rules)
        send('PATCH', `/txns/${id}`, { patch: { categoryId }, rules: changedRules(data.rules, rules) }, andTotals)
      },
      upsertCategory: (c) => {
        setData((d) => {
          const exists = d.categories.some((x) => x.id === c.id)
          let categories = exists ? d.categories.map((x) => (x.id === c.id ? c : x)) : [...d.categories, c]
          if (c.isDefault) categories = categories.map((x) => (x.id === c.id ? x : { ...x, isDefault: false }))
          return { ...d, categories }
        })
        later(`cat:${c.id}`, () => send('PUT', `/categories/${c.id}`, c, andTotals))
      },
      saveAccount: (a) => {
        setData((d) => {
          const exists = d.accounts.some((x) => x.id === a.id)
          return { ...d, accounts: exists ? d.accounts.map((x) => (x.id === a.id ? a : x)) : [...d.accounts, a] }
        })
        later(`acct:${a.id}`, () => send('PUT', `/accounts/${a.id}`, a))
      },
      saveSettings: (patch) => {
        setData((d) => ({ ...d, settings: { ...d.settings, ...patch } }))
        send('PUT', '/settings', patch, { reload: 'startMonth' in patch })
      },
      saveClose: (c) => {
        setData((d) => ({ ...d, closes: [...d.closes.filter((x) => x.month !== c.month), c] }))
        send('PUT', `/closes/${c.month}`, c)
        toast(`Saved the ${monthLabel(c.month)} close`)
      },
      importLegacyYear: async (i) => {
        await call('POST', '/legacy-year', i)
        await reload()
      },
      exportAll: () => call<BudgetData>('GET', '/export'),
      restore: async (d) => {
        await call('POST', '/restore', { data: d })
        await reload()
      },
    }
  }, [data, setData, months, send, later, loadMonth, reload, toast])

  if (status !== 'ready' || !data.ready)
    return (
      <div className="page">
        <p className="muted">{status === 'offline' ? "Couldn't load the budget: the server can't be reached." : 'Loading…'}</p>
        {status === 'offline' && <button onClick={() => void reload()}>Try again</button>}
      </div>
    )
  return <Ctx.Provider value={store}>{children}</Ctx.Provider>
}

export function useBudget(): BudgetStore {
  const s = useContext(Ctx)
  if (!s) throw new Error('useBudget must be used inside BudgetProvider')
  return s
}

/** The transactions of one month, loaded when first shown; undefined while loading. */
export function useMonthTxns(month: MonthKey): Txn[] | undefined {
  const { months, watchMonth } = useBudget()
  // watchMonth changes identity on every render; only re-run when the month changes.
  const watch = useRef(watchMonth)
  watch.current = watchMonth
  useEffect(() => watch.current(month), [month])
  return months[month]
}
