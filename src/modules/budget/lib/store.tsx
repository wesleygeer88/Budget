import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { BudgetData, Category, MonthClose, Rule, Txn } from './model'
import { defaultData } from './defaults'
import { learnRule } from './rules'
import { useCloudSync, type SyncStatus } from './cloudSync'

/**
 * Where budget data lives. v1 keeps it in this browser (localStorage);
 * a shared backend (so both phones see the same data) plugs in here later.
 */
export interface BudgetRepository {
  load(): BudgetData | null
  save(data: BudgetData): void
}

const KEY = 'lifeapp.budget.v1'

export const localRepository: BudgetRepository = {
  load() {
    try {
      const raw = localStorage.getItem(KEY)
      return raw ? (JSON.parse(raw) as BudgetData) : null
    } catch {
      return null
    }
  },
  save(data) {
    try {
      localStorage.setItem(KEY, JSON.stringify(data))
    } catch {
      // storage full or blocked; data stays in memory for this session
    }
  },
}

export interface BudgetStore {
  data: BudgetData
  /** Where data is being saved: shared store, or this browser only. */
  sync: SyncStatus
  replaceAll(data: BudgetData): void
  update(fn: (d: BudgetData) => BudgetData): void
  addTxns(txns: Txn[], rules?: Rule[]): void
  updateTxn(id: string, patch: Partial<Txn>): void
  deleteTxns(ids: string[]): void
  /** Set a transaction's category and remember it for similar descriptions. */
  categorize(id: string, categoryId: string): void
  upsertCategory(c: Category): void
  saveClose(c: MonthClose): void
}

const Ctx = createContext<BudgetStore | null>(null)

export function BudgetProvider({ children, repo = localRepository }: { children: ReactNode; repo?: BudgetRepository }) {
  const [data, setData] = useState<BudgetData>(() => repo.load() ?? defaultData())
  useEffect(() => repo.save(data), [data, repo])
  const sync = useCloudSync(data, setData)

  const update = useCallback((fn: (d: BudgetData) => BudgetData) => setData((d) => fn(d)), [])

  const store = useMemo<BudgetStore>(
    () => ({
      data,
      sync,
      update,
      replaceAll: (d) => setData(d),
      addTxns: (txns, rules) =>
        update((d) => ({ ...d, txns: [...d.txns, ...txns], rules: rules ?? d.rules })),
      updateTxn: (id, patch) =>
        update((d) => ({ ...d, txns: d.txns.map((t) => (t.id === id ? { ...t, ...patch } : t)) })),
      deleteTxns: (ids) => {
        const s = new Set(ids)
        update((d) => ({ ...d, txns: d.txns.filter((t) => !s.has(t.id)) }))
      },
      categorize: (id, categoryId) =>
        update((d) => {
          const t = d.txns.find((x) => x.id === id)
          if (!t) return d
          return {
            ...d,
            txns: d.txns.map((x) => (x.id === id ? { ...x, categoryId } : x)),
            rules: learnRule(d.rules, t.description, categoryId, t.kind),
          }
        }),
      upsertCategory: (c) =>
        update((d) => {
          const exists = d.categories.some((x) => x.id === c.id)
          let categories = exists ? d.categories.map((x) => (x.id === c.id ? c : x)) : [...d.categories, c]
          if (c.isDefault) categories = categories.map((x) => (x.id === c.id ? x : { ...x, isDefault: false }))
          return { ...d, categories }
        }),
      saveClose: (c) =>
        update((d) => ({ ...d, closes: [...d.closes.filter((x) => x.month !== c.month), c] })),
    }),
    [data, sync, update],
  )

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>
}

export function useBudget(): BudgetStore {
  const s = useContext(Ctx)
  if (!s) throw new Error('useBudget must be used inside BudgetProvider')
  return s
}
