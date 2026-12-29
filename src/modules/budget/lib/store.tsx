import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useToast } from '../../../core/feedback'
import { api } from '../../../core/server'
import { useServerCopy } from '../../../core/useServerCopy'
import type { Account, BudgetData, BudgetSettings, Category, Found, Imported, Ledger, MonthClose, MonthKey, Move, Rule, Txn, TxnKind } from './model'
import { defaultData } from './defaults'
import { learnRule } from './rules'
import { isPart } from './split'
import { addToTotals, monthOf } from './calc'
import { money, monthLabel } from './format'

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
  /** Goes up with every saved change (also someone else's): time to look again. */
  version: number
  /** Transactions in a date range (inclusive), straight from the server. */
  fetchTxns(from: string, to: string): Promise<Txn[]>
  /** All parts of a purchase that's split over categories. */
  fetchParts(batchId: string): Promise<Txn[]>
  /** Transactions from every month: `q`, `category`, `when`, `who`, `limit` (see search in worker/budget.ts). */
  search(params: URLSearchParams): Promise<Found>
  /** What was typed before that fits this, each with the category it had last. */
  namesLike(typed: string, kind: TxnKind): Promise<{ name: string; categoryId: string | null }[]>
  /** The last statements imported, newest first. */
  lastImports(): Promise<Imported[]>
  /** Take a whole import back; shows a message with Undo. */
  takeBack(i: Imported): void
  addTxns(txns: Txn[], rules?: Rule[]): void
  /** Change a purchase: one transaction, or one for each part when it's split. `rules` when a category was learned with it. */
  editTxns(before: Txn[], after: Txn[], rules?: Rule[]): void
  /** Deleting shows a message with Undo, unless it is one itself (`quietly`). */
  deleteTxns(txns: Txn[], quietly?: boolean): void
  /** Set a transaction's category and remember it for similar descriptions. */
  categorize(t: Txn, categoryId: string): void
  /** The same category for several; shows a message with Undo. */
  categorizeAll(txns: Txn[], categoryId: string): void
  /** Move money from one bank to another, or change that. */
  saveMove(m: Move): void
  /** Shows a message with Undo. */
  deleteMove(m: Move): void
  /** Save new or changed categories together (a new default bank changes two). */
  saveCategories(list: Category[]): void
  /** Put a category somewhere else in the list: right before another one, or last. */
  placeCategory(id: string, before: string | null): void
  saveAccount(a: Account): void
  saveSettings(patch: Partial<BudgetSettings>): void
  /** Shows a message, unless what called it does (`quietly`). */
  saveClose(c: MonthClose, quietly?: boolean): void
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
  moves: [],
  legacyYears: [],
  me: null,
}

/** Rules in `next` that are new or changed compared to `prev`. */
function changedRules(prev: Rule[], next: Rule[]): Rule[] {
  const have = new Map(prev.map((r) => [`${r.kind}|${r.pattern}`, r.categoryId]))
  return next.filter((r) => have.get(`${r.kind}|${r.pattern}`) !== r.categoryId)
}

/** What can be changed about a transaction. */
const FIELDS = ['date', 'amount', 'description', 'kind', 'categoryId', 'who', 'batchId'] as const

const byDate = (a: { date: string }, b: { date: string }) => a.date.localeCompare(b.date)

/** Transactions taken out and others put in. */
interface Swap {
  out: Txn[]
  into: Txn[]
}
/** A month's list after that. Doing it twice changes nothing more. */
function swapped(list: Txn[], m: MonthKey, { out, into }: Swap): Txn[] {
  const ids = new Set([...out, ...into].map((t) => t.id))
  const add = into.filter((t) => monthOf(t.date) === m)
  return add.length || list.some((t) => ids.has(t.id)) ? [...list.filter((t) => !ids.has(t.id)), ...add].sort(byDate) : list
}

/** How often a month that couldn't be fetched is asked for again. */
const RETRY_EVERY = 5_000

export function BudgetProvider({ children }: { children: ReactNode }) {
  const [months, setMonths] = useState<Record<MonthKey, Txn[]>>({})
  const watched = useRef(new Map<MonthKey, number>())
  /** Categories changed in Setup and not sent yet. */
  const changed = useRef(new Map<string, Category>())
  const timers = useRef(new Map<string, { timer: ReturnType<typeof setTimeout>; go: () => void; release: () => void }>())
  const toast = useToast()

  /** What changes while months are on their way here: what arrives may not have it yet. */
  const arriving = useRef(new Set<Swap[]>())
  const loadMonths = useCallback(async (which: MonthKey[]) => {
    const meanwhile: Swap[] = []
    arriving.current.add(meanwhile)
    try {
      const got = await Promise.all(which.map(async (m) => ({ m, ...(await call<{ txns: Txn[] }>('GET', `/txns?month=${m}`)) })))
      setMonths((all) => ({ ...all, ...Object.fromEntries(got.map(({ m, txns }) => [m, meanwhile.reduce((l, s) => swapped(l, m, s), txns)])) }))
    } catch {
      /* ConnectionBar shows it */
    } finally {
      arriving.current.delete(meanwhile)
    }
  }, [])
  const have = useRef(months)
  have.current = months
  useEffect(() => {
    const again = setInterval(() => {
      const missing = [...watched.current.keys()].filter((m) => !(m in have.current))
      if (missing.length && !arriving.current.size) void loadMonths(missing)
    }, RETRY_EVERY)
    return () => clearInterval(again)
  }, [loadMonths])

  const { data, setData, status, send, hold, reload } = useServerCopy<Books>('/budget', EMPTY, async (b) => {
    // A brand-new budget: start from the default setup.
    if (!b.ready) return send('POST', '/restore', { data: defaultData(), onlyIfEmpty: true }, { reload: true })
    // Months nobody looks at now may have changed too: they're fetched again when they're opened.
    setMonths((all) => Object.fromEntries(Object.entries(all).filter(([m]) => watched.current.has(m))))
    await loadMonths([...watched.current.keys()])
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
    /** Take transactions out and put others in: in the loaded months and in the figures, before the server answers. */
    const change = (out: Txn[], into: Txn[]) => {
      for (const meanwhile of arriving.current) meanwhile.push({ out, into })
      setMonths((all) => Object.fromEntries(Object.entries(all).map(([m, l]) => [m, swapped(l, m, { out, into })])))
      setData((d) => ({ ...d, totals: addToTotals(addToTotals(d.totals, out, -1), into) }))
    }
    const setRules = (rules: Rule[]) => setData((d) => ({ ...d, rules }))
    const setMoves = (change: (all: Move[]) => Move[]) => setData((d) => ({ ...d, moves: change(d.moves).sort(byDate) }))
    const nameOf = (id: string) => data.categories.find((c) => c.id === id)?.name ?? '?'
    // Totals change with these, so load the books again once they're saved.
    const andTotals = { reload: true }
    return {
      data,
      version: data.version,
      months,
      watchMonth: (m) => {
        const w = watched.current
        w.set(m, (w.get(m) ?? 0) + 1)
        if (!(m in months)) void loadMonths([m])
        return () => {
          const n = (w.get(m) ?? 1) - 1
          if (n) w.set(m, n)
          else w.delete(m)
        }
      },
      fetchTxns: async (from, to) => (await call<{ txns: Txn[] }>('GET', `/txns?from=${from}&to=${to}`)).txns,
      fetchParts: async (batchId) => (await call<{ txns: Txn[] }>('GET', `/txns?batch=${batchId}`)).txns,
      search: (params) => call<Found>('GET', `/search?${params}`),
      namesLike: async (q, kind) => (await call<{ names: { name: string; categoryId: string | null }[] }>('GET', `/names?${new URLSearchParams({ q, kind })}`)).names,
      lastImports: async () => (await call<{ imports: Imported[] }>('GET', '/imports')).imports,
      takeBack: ({ ids }) => {
        send('POST', '/txns/delete', { ids }, andTotals)
        toast(`${ids.length} transactions taken back`, { action: { label: 'Undo', run: () => send('POST', '/txns/restore', { ids }, andTotals) } })
      },
      addTxns: (txns, rules) => {
        change([], txns)
        const newRules = rules ? changedRules(data.rules, rules) : []
        if (rules) setRules(rules)
        send('POST', '/txns', { txns, rules: newRules }, andTotals)
      },
      editTxns: (before, after, rules) => {
        change(before, after)
        const newRules = rules ? changedRules(data.rules, rules) : []
        if (rules) setRules(rules)
        const [first, ...parts] = after
        if (before.length > 1) {
          const remove = before.filter((t) => !after.some((x) => x.id === t.id)).map((t) => t.id)
          return send('PUT', '/txns', { txns: after, remove, rules: newRules }, andTotals)
        }
        // Only what's different, so what the other person changed meanwhile stays.
        const patch = Object.fromEntries(FIELDS.filter((k) => first[k] !== before[0][k]).map((k) => [k, first[k] ?? null]))
        send('PATCH', `/txns/${first.id}`, { patch, add: parts, rules: newRules }, andTotals)
      },
      deleteTxns: (txns, quietly) => {
        const ids = txns.map((t) => t.id)
        change(txns, [])
        send('POST', '/txns/delete', { ids }, andTotals)
        if (quietly) return
        const undo = () => {
          change([], txns)
          send('POST', '/txns/restore', { ids }, andTotals)
        }
        const [t, ...rest] = txns
        // A split purchase is one thing, and × in a list deletes one part of it.
        const several = rest.some((x) => !isPart(x) || x.batchId !== t.batchId)
        const what = several ? `${txns.length} transactions` : `${isPart(t) && !rest.length ? `${money(t.amount)} of ` : ''}“${t.description}”`
        toast(`${what} deleted`, { action: { label: 'Undo', run: undo } })
      },
      categorize: (t, categoryId) => {
        change([t], [{ ...t, categoryId }])
        // One part of a purchase says nothing about the next one from that store.
        const rules = isPart(t) ? data.rules : learnRule(data.rules, t.description, categoryId, t.kind)
        setRules(rules)
        send('PATCH', `/txns/${t.id}`, { patch: { categoryId }, rules: changedRules(data.rules, rules) }, andTotals)
      },
      categorizeAll: (txns, categoryId) => {
        const ids = txns.map((t) => t.id)
        const done = txns.map((t) => ({ ...t, categoryId }))
        change(txns, done)
        send('POST', '/txns/category', { ids, categoryId }, andTotals)
        const undo = () => {
          change(done, txns)
          send('POST', '/txns/category', { ids, categoryId: null }, andTotals)
        }
        toast(`${txns.length} more put in ${nameOf(categoryId)}`, { action: { label: 'Undo', run: undo } })
      },
      saveMove: (m) => {
        const before = data.moves.find((x) => x.id === m.id)
        setMoves((all) => [...all.filter((x) => x.id !== m.id), m])
        if (before) return send('PATCH', `/moves/${m.id}`, { ...m, note: m.note ?? null })
        send('POST', '/moves', m)
        const undo = () => {
          setMoves((all) => all.filter((x) => x.id !== m.id))
          send('POST', '/moves/delete', { ids: [m.id] })
        }
        toast(`Moved ${money(m.amount)} from ${nameOf(m.from)} to ${nameOf(m.to)}`, { action: { label: 'Undo', run: undo } })
      },
      deleteMove: (m) => {
        setMoves((all) => all.filter((x) => x.id !== m.id))
        send('POST', '/moves/delete', { ids: [m.id] })
        const undo = () => {
          setMoves((all) => [...all, m])
          send('POST', '/moves/restore', { ids: [m.id] })
        }
        toast(`Deleted the move of ${money(m.amount)} from ${nameOf(m.from)} to ${nameOf(m.to)}`, { action: { label: 'Undo', run: undo } })
      },
      placeCategory: (id, before) => {
        const held = data.categories.find((c) => c.id === id)
        if (!held || id === before) return
        const rest = data.categories.filter((c) => c.id !== id)
        const i = before ? rest.findIndex((c) => c.id === before) : rest.length
        const categories = [...rest.slice(0, i), held, ...rest.slice(i)]
        setData((d) => ({ ...d, categories }))
        send('PUT', '/categories/order', { ids: categories.map((c) => c.id) })
      },
      saveCategories: (list) => {
        const next = new Map(list.map((c) => [c.id, c]))
        setData((d) => {
          const known = new Set(d.categories.map((c) => c.id))
          return { ...d, categories: [...d.categories.map((c) => next.get(c.id) ?? c), ...list.filter((c) => !known.has(c.id))] }
        })
        for (const c of list) changed.current.set(c.id, c)
        later('categories', () => {
          const categories = [...changed.current.values()]
          changed.current.clear()
          send('PUT', '/categories', { categories }, andTotals)
        })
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
      saveClose: (c, quietly) => {
        setData((d) => ({ ...d, closes: [...d.closes.filter((x) => x.month !== c.month), c] }))
        send('PUT', `/closes/${c.month}`, c)
        if (!quietly) toast(`Saved the ${monthLabel(c.month)} close`)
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
  }, [data, setData, months, send, later, loadMonths, reload, toast])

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
