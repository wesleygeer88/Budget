import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Account, BudgetData, BudgetSettings, Category, Ledger, MonthClose, MonthKey, Rule, Txn } from './model'
import { defaultData } from './defaults'
import { learnRule } from './rules'
import { addToTotals, monthOf } from './calc'

/**
 * Budget data lives on the server (/api/budget, one database row per transaction, category, account...).
 * The app keeps settings, categories, accounts, rules, closes and monthly totals loaded, and loads
 * transactions a month at a time. Changes show at once and are sent as small writes; every write
 * bumps a version number that other open browsers check, so both people see each other's changes.
 */

export type SyncStatus = 'connecting' | 'synced' | 'saving' | 'error'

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
  sync: SyncStatus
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

class ApiError extends Error {}

async function call<T = { version?: number }>(method: string, path: string, body?: unknown): Promise<T> {
  const r = await fetch(`/api/budget${path}`, {
    method,
    headers: body === undefined ? { accept: 'application/json' } : { 'content-type': 'application/json', accept: 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const isJson = (r.headers.get('content-type') ?? '').includes('json')
  const j = isJson ? await r.json().catch(() => ({})) : {}
  if (!r.ok || !isJson) throw new ApiError((j as { error?: string }).error ?? `Request failed (${r.status})`)
  return j as T
}

type Books = Ledger & { version: number; ready: boolean }

/** Rules in `next` that are new or changed compared to `prev`. */
function changedRules(prev: Rule[], next: Rule[]): Rule[] {
  const have = new Map(prev.map((r) => [`${r.kind}|${r.pattern}`, r.categoryId]))
  return next.filter((r) => have.get(`${r.kind}|${r.pattern}`) !== r.categoryId)
}

const sortTxns = (l: Txn[]) => [...l].sort((a, b) => a.date.localeCompare(b.date))

export function BudgetProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<Ledger | null>(null)
  const [months, setMonths] = useState<Record<MonthKey, Txn[]>>({})
  const [sync, setSync] = useState<SyncStatus>('connecting')
  const [loadError, setLoadError] = useState('')

  const version = useRef(0)
  const pending = useRef(0)
  const stale = useRef(false)
  const watched = useRef(new Map<MonthKey, number>())
  const timers = useRef(new Map<string, { timer: ReturnType<typeof setTimeout>; run: () => Promise<unknown> }>())
  const dataRef = useRef(data)
  dataRef.current = data

  const loadMonth = useCallback(async (m: MonthKey) => {
    const r = await call<{ txns: Txn[] }>('GET', `/txns?month=${m}`)
    setMonths((all) => ({ ...all, [m]: r.txns }))
  }, [])

  /** Load the books (and the months on screen) from the server. */
  const refresh = useCallback(async (): Promise<void> => {
    try {
      let b = await call<Books>('GET', '')
      if (!b.ready) {
        // A brand-new budget: start from the default setup.
        await call('POST', '/restore', { data: defaultData(), onlyIfEmpty: true })
        b = await call<Books>('GET', '')
      }
      if (pending.current) {
        // A change of ours is still on its way; load again once it lands.
        stale.current = true
        return
      }
      version.current = b.version
      stale.current = false
      const { version: _v, ready: _r, ...ledger } = b
      setData(ledger)
      const ms = [...watched.current.keys()]
      const loaded = await Promise.all(ms.map((m) => call<{ txns: Txn[] }>('GET', `/txns?month=${m}`).then((r) => [m, r.txns] as const)))
      setMonths(Object.fromEntries(loaded))
      setSync('synced')
      setLoadError('')
    } catch (e) {
      setSync('error')
      if (!dataRef.current) setLoadError((e as Error).message)
    }
  }, [])

  /** Send one change. `reload` = totals change, so load the books again afterwards. */
  const send = useCallback(
    async (method: string, path: string, body: unknown, reload = false) => {
      pending.current++
      setSync('saving')
      try {
        const r = await call(method, path, body)
        if (typeof r.version === 'number') {
          // Someone else changed something in between: load their change too.
          if (r.version !== version.current + 1) stale.current = true
          version.current = Math.max(version.current, r.version)
        }
        if (reload) stale.current = true
      } catch {
        stale.current = true
        setSync('error')
      } finally {
        pending.current--
        if (!pending.current) {
          if (stale.current) await refresh()
          else setSync((s) => (s === 'error' ? s : 'synced'))
        }
      }
    },
    [refresh],
  )

  /** Typing in a field writes once it pauses, not on every keystroke. */
  const later = useCallback((key: string, run: () => Promise<unknown>) => {
    const t = timers.current.get(key)
    if (t) clearTimeout(t.timer)
    else pending.current++
    setSync('saving')
    const timer = setTimeout(() => {
      timers.current.delete(key)
      pending.current--
      void run()
    }, 500)
    timers.current.set(key, { timer, run })
  }, [])

  useEffect(() => {
    void refresh()
    // Pick up the other person's changes.
    const check = async () => {
      if (document.visibilityState !== 'visible') return
      try {
        const r = await call<{ version: number }>('GET', '/version')
        if (r.version !== version.current) {
          if (pending.current) stale.current = true
          else await refresh()
        }
      } catch {
        // offline for a moment; try again next time
      }
    }
    const t = setInterval(check, 20000)
    document.addEventListener('visibilitychange', check)
    // Send anything still waiting before the page closes.
    const flush = () => {
      for (const [key, t] of timers.current) {
        clearTimeout(t.timer)
        timers.current.delete(key)
        void t.run()
      }
    }
    window.addEventListener('pagehide', flush)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('pagehide', flush)
    }
  }, [refresh])

  const store = useMemo<BudgetStore | null>(() => {
    if (!data) return null
    const editMonths = (fn: (l: Txn[], m: MonthKey) => Txn[]) =>
      setMonths((all) => Object.fromEntries(Object.entries(all).map(([m, l]) => [m, fn(l, m)])))
    const setRules = (rules: Rule[]) => setData((d) => (d ? { ...d, rules } : d))
    return {
      data,
      sync,
      months,
      watchMonth: (m) => {
        const w = watched.current
        w.set(m, (w.get(m) ?? 0) + 1)
        if (!(m in months)) void loadMonth(m).catch(() => setSync('error'))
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
        setData((d) => (d ? { ...d, totals: addToTotals(d.totals, txns) } : d))
        const newRules = rules ? changedRules(data.rules, rules) : []
        if (rules) setRules(rules)
        void send('POST', '/txns', { txns, rules: newRules }, true)
      },
      deleteTxns: (ids) => {
        const s = new Set(ids)
        editMonths((l) => (l.some((t) => s.has(t.id)) ? l.filter((t) => !s.has(t.id)) : l))
        void send('POST', '/txns/delete', { ids }, true)
      },
      categorize: (id, categoryId) => {
        const t = Object.values(months)
          .flat()
          .find((x) => x.id === id)
        editMonths((l) => (l.some((x) => x.id === id) ? l.map((x) => (x.id === id ? { ...x, categoryId } : x)) : l))
        const rules = t ? learnRule(data.rules, t.description, categoryId, t.kind) : data.rules
        setRules(rules)
        void send('PATCH', `/txns/${id}`, { patch: { categoryId }, rules: changedRules(data.rules, rules) }, true)
      },
      upsertCategory: (c) => {
        setData((d) => {
          if (!d) return d
          const exists = d.categories.some((x) => x.id === c.id)
          let categories = exists ? d.categories.map((x) => (x.id === c.id ? c : x)) : [...d.categories, c]
          if (c.isDefault) categories = categories.map((x) => (x.id === c.id ? x : { ...x, isDefault: false }))
          return { ...d, categories }
        })
        later(`cat:${c.id}`, () => send('PUT', `/categories/${c.id}`, c, true))
      },
      saveAccount: (a) => {
        setData((d) => {
          if (!d) return d
          const exists = d.accounts.some((x) => x.id === a.id)
          return { ...d, accounts: exists ? d.accounts.map((x) => (x.id === a.id ? a : x)) : [...d.accounts, a] }
        })
        later(`acct:${a.id}`, () => send('PUT', `/accounts/${a.id}`, a))
      },
      saveSettings: (patch) => {
        setData((d) => (d ? { ...d, settings: { ...d.settings, ...patch } } : d))
        void send('PUT', '/settings', patch, 'startMonth' in patch)
      },
      saveClose: (c) => {
        setData((d) => (d ? { ...d, closes: [...d.closes.filter((x) => x.month !== c.month), c] } : d))
        void send('PUT', `/closes/${c.month}`, c)
      },
      importLegacyYear: async (i) => {
        await call('POST', '/legacy-year', i)
        await refresh()
      },
      exportAll: () => call<BudgetData>('GET', '/export'),
      restore: async (d) => {
        await call('POST', '/restore', { data: d })
        await refresh()
      },
    }
  }, [data, sync, months, send, later, loadMonth, refresh])

  if (!store)
    return (
      <div className="page">
        <p className="muted">{loadError ? `Couldn't load the budget: ${loadError}` : 'Loading…'}</p>
        {loadError && <button onClick={() => void refresh()}>Try again</button>}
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
