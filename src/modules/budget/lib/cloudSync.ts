import { useEffect, useRef, useState } from 'react'
import type { BudgetData, Txn } from './model'
import { monthOf } from './calc'

/**
 * Shared storage when the app runs as a claude.ai artifact: the artifact's own database.
 * Layout (one document per month keeps every document small and edits independent):
 *   budget/config        settings, categories, accounts, rules, month-end closes
 *   months/<YYYY-MM>     { txns: Txn[] } for that month
 * Anywhere else (local dev, a plain host) this does nothing and data stays in the browser.
 */

export type SyncStatus = 'local' | 'connecting' | 'synced' | 'saving' | 'error'

// Minimal shapes of the platform's db namespace (see the artifact runtime's db.d.ts).
interface Snap {
  id: string
  exists: boolean
  data(): Record<string, unknown> | undefined
  metadata: { fromCache: boolean }
}
interface QuerySnap {
  docs: Snap[]
  metadata: { fromCache: boolean }
}
interface DocRef {
  set(d: Record<string, unknown>): Promise<void>
  delete(): Promise<void>
  onSnapshot(next: (s: Snap) => void, err?: (e: { code: string; message: string }) => void): () => void
}
interface CollRef {
  limit(n: number): { onSnapshot(next: (s: QuerySnap) => void, err?: (e: { code: string; message: string }) => void): () => void }
}
interface DB {
  doc(path: string): DocRef
  collection(path: string): CollRef
}
declare global {
  interface Window {
    claude?: { use(name: string): Promise<unknown> }
  }
}

const CONFIG = 'budget/config'
const monthPath = (m: string) => `months/${m}`

type Docs = Map<string, string> // path -> JSON body

function toDocs(data: BudgetData): Docs {
  const { txns, ...config } = data
  const docs: Docs = new Map([[CONFIG, JSON.stringify(config)]])
  const byMonth = new Map<string, Txn[]>()
  for (const t of txns) {
    const m = monthOf(t.date)
    byMonth.set(m, [...(byMonth.get(m) ?? []), t])
  }
  for (const [m, list] of byMonth) docs.set(monthPath(m), JSON.stringify({ txns: list }))
  return docs
}

function fromDocs(config: Record<string, unknown>, months: Map<string, Txn[]>): BudgetData {
  const txns = [...months.keys()].sort().flatMap((m) => months.get(m) ?? [])
  return { ...(config as Omit<BudgetData, 'txns'>), txns }
}

export function useCloudSync(data: BudgetData, setData: (d: BudgetData) => void): SyncStatus {
  const [status, setStatus] = useState<SyncStatus>(() => (typeof window !== 'undefined' && window.claude ? 'connecting' : 'local'))
  const dbRef = useRef<DB | null>(null)
  const ready = useRef(false)
  /** What the store holds, as far as this view knows. */
  const remote = useRef<Docs>(new Map())
  const queues = useRef(new Map<string, Promise<void>>())
  const pending = useRef(0)
  const latest = useRef(data)
  latest.current = data

  // Connect and subscribe once.
  useEffect(() => {
    if (!window.claude) return
    let unsubs: (() => void)[] = []
    let cancelled = false
    let config: { body?: Record<string, unknown>; final: boolean } = { final: false }
    let months: { map: Map<string, Txn[]>; final: boolean } = { map: new Map(), final: false }
    const timer = setTimeout(() => {
      if (!ready.current) setStatus('local')
    }, 10000)

    const apply = () => {
      if (!config.final || !months.final) return
      const remoteDocs: Docs = new Map()
      if (config.body) remoteDocs.set(CONFIG, JSON.stringify(config.body))
      for (const [m, list] of months.map) remoteDocs.set(monthPath(m), JSON.stringify({ txns: list }))
      remote.current = remoteDocs
      if (!ready.current) {
        ready.current = true
        clearTimeout(timer)
        if (!config.body && months.map.size === 0) {
          // Empty store: this browser's data becomes the shared copy.
          setStatus('synced')
          push(latest.current)
          return
        }
      }
      if (config.body) {
        setStatus(pending.current ? 'saving' : 'synced')
        setData(fromDocs(config.body, months.map))
      }
    }

    window.claude
      .use('db')
      .then((ns) => {
        if (cancelled) return
        const db = ns as DB | null
        if (!db) {
          setStatus('local')
          return
        }
        dbRef.current = db
        const onErr = (e: { code: string }) => {
          if (e.code === 'revoked' || e.code === 'not_granted') setStatus('local')
          else setStatus('error')
        }
        unsubs.push(
          db.doc(CONFIG).onSnapshot((s) => {
            config = { body: s.exists ? (s.data() as Record<string, unknown>) : undefined, final: config.final || !s.metadata.fromCache }
            apply()
          }, onErr),
        )
        unsubs.push(
          db
            .collection('months')
            .limit(1000)
            .onSnapshot((q) => {
              const map = new Map<string, Txn[]>()
              for (const d of q.docs) if (d.exists) map.set(d.id, ((d.data()?.txns as Txn[]) ?? []))
              months = { map, final: months.final || !q.metadata.fromCache }
              apply()
            }, onErr),
        )
      })
      .catch(() => setStatus('local'))

    return () => {
      cancelled = true
      clearTimeout(timer)
      unsubs.forEach((u) => u())
      unsubs = []
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /** Write every document that differs from what the store holds; one write at a time per document. */
  const push = (d: BudgetData) => {
    const db = dbRef.current
    if (!db || !ready.current) return
    const next = toDocs(d)
    const writes: [string, string | null][] = []
    for (const [path, body] of next) if (remote.current.get(path) !== body) writes.push([path, body])
    for (const path of remote.current.keys()) if (!next.has(path)) writes.push([path, null])
    for (const [path, body] of writes) {
      if (body === null) remote.current.delete(path)
      else remote.current.set(path, body)
      pending.current++
      setStatus('saving')
      const prev = queues.current.get(path) ?? Promise.resolve()
      const run = prev
        .then(() => (body === null ? db.doc(path).delete() : db.doc(path).set(JSON.parse(body))))
        .then(
          () => {
            pending.current--
            if (!pending.current) setStatus('synced')
          },
          () => {
            pending.current--
            setStatus('error')
          },
        )
      queues.current.set(path, run)
    }
  }

  // Push local edits (remote updates set `remote` first, so they produce no writes).
  // Debounced so typing in a field writes once, not on every keystroke.
  useEffect(() => {
    if (!ready.current) return
    const t = setTimeout(() => push(data), 400)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data])

  return status
}
