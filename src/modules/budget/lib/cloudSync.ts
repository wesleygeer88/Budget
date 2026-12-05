import { useEffect, useRef, useState } from 'react'
import type { BudgetData, Txn } from './model'
import { monthOf } from './calc'

/**
 * Shared storage. Two backends with the same document layout:
 * - the app's own server (Cloudflare Worker + D1) at /api/budget
 * - the artifact database when the app runs as a claude.ai artifact
 * Layout (one document per month keeps every document small and edits independent):
 *   budget/config        settings, categories, accounts, rules, month-end closes
 *   months/<YYYY-MM>     { txns: Txn[] } for that month
 * With neither (plain local dev), data stays in the browser.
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


type RemoteState = { config?: Record<string, unknown>; months: Map<string, Txn[]> }
interface Remote {
  /** Calls `next` with the full remote state; first call is the initial load. */
  subscribe(next: (s: RemoteState) => void, fail: (fatal: boolean) => void): () => void
  write(path: string, body: Record<string, unknown> | null): Promise<void>
}

function artifactRemote(db: DB): Remote {
  return {
    subscribe(next, fail) {
      let config: { body?: Record<string, unknown>; final: boolean } = { final: false }
      let months: { map: Map<string, Txn[]>; final: boolean } = { map: new Map(), final: false }
      const emit = () => config.final && months.final && next({ config: config.body, months: months.map })
      const onErr = (e: { code: string }) => fail(e.code === 'revoked' || e.code === 'not_granted')
      const u1 = db.doc(CONFIG).onSnapshot((s) => {
        config = { body: s.exists ? (s.data() as Record<string, unknown>) : undefined, final: config.final || !s.metadata.fromCache }
        emit()
      }, onErr)
      const u2 = db
        .collection('months')
        .limit(1000)
        .onSnapshot((q) => {
          const map = new Map<string, Txn[]>()
          for (const d of q.docs) if (d.exists) map.set(d.id, (d.data()?.txns as Txn[]) ?? [])
          months = { map, final: months.final || !q.metadata.fromCache }
          emit()
        }, onErr)
      return () => {
        u1()
        u2()
      }
    },
    write: (path, body) => (body === null ? db.doc(path).delete() : db.doc(path).set(body)),
  }
}

const apiUrl = (path: string) => (path === CONFIG ? '/api/budget/config' : `/api/budget/${path}`)

function httpRemote(): Remote {
  return {
    subscribe(next, fail) {
      let stamp = ''
      let stopped = false
      const load = async () => {
        try {
          const r = await fetch('/api/budget', { headers: { accept: 'application/json' } })
          if (!r.ok) throw new Error(String(r.status))
          const j = (await r.json()) as { config: Record<string, unknown> | null; months: Record<string, { txns: Txn[] }>; stamp: string }
          if (stopped || (stamp && j.stamp === stamp)) return
          stamp = j.stamp
          next({ config: j.config ?? undefined, months: new Map(Object.entries(j.months).map(([m, v]) => [m, v.txns ?? []])) })
        } catch {
          if (!stopped) fail(false)
        }
      }
      load()
      // Pick up the other person's changes.
      const timer = setInterval(load, 20000)
      const onFocus = () => document.visibilityState === 'visible' && load()
      document.addEventListener('visibilitychange', onFocus)
      return () => {
        stopped = true
        clearInterval(timer)
        document.removeEventListener('visibilitychange', onFocus)
      }
    },
    async write(path, body) {
      const r = await fetch(apiUrl(path), {
        method: body === null ? 'DELETE' : 'PUT',
        headers: { 'content-type': 'application/json' },
        body: body === null ? undefined : JSON.stringify(body),
      })
      if (!r.ok) throw new Error(String(r.status))
    },
  }
}

/** Find the backend this copy of the app can use, or null for browser-only. */
async function connect(): Promise<Remote | null> {
  if (window.claude) {
    const db = (await window.claude.use('db').catch(() => null)) as DB | null
    return db ? artifactRemote(db) : null
  }
  try {
    const r = await fetch('/api/me', { headers: { accept: 'application/json' } })
    return r.ok && (r.headers.get('content-type') ?? '').includes('json') ? httpRemote() : null
  } catch {
    return null
  }
}

export function useCloudSync(data: BudgetData, setData: (d: BudgetData) => void): SyncStatus {
  const [status, setStatus] = useState<SyncStatus>('connecting')
  const remoteRef = useRef<Remote | null>(null)
  const ready = useRef(false)
  /** What the store holds, as far as this view knows. */
  const remote = useRef<Docs>(new Map())
  const queues = useRef(new Map<string, Promise<void>>())
  const pending = useRef(0)
  const latest = useRef(data)
  latest.current = data

  useEffect(() => {
    let unsub = () => {}
    let cancelled = false
    const timer = setTimeout(() => {
      if (!ready.current) setStatus('local')
    }, 10000)
    connect().then((rem) => {
      if (cancelled) return
      if (!rem) {
        clearTimeout(timer)
        setStatus('local')
        return
      }
      remoteRef.current = rem
      unsub = rem.subscribe(
        ({ config, months }) => {
          const remoteDocs: Docs = new Map()
          if (config) remoteDocs.set(CONFIG, JSON.stringify(config))
          for (const [m, list] of months) remoteDocs.set(monthPath(m), JSON.stringify({ txns: list }))
          remote.current = remoteDocs
          if (!ready.current) {
            ready.current = true
            clearTimeout(timer)
            if (!config && months.size === 0) {
              // Empty store: this browser's data becomes the shared copy.
              setStatus('synced')
              push(latest.current)
              return
            }
          }
          if (config && !pending.current) {
            setStatus('synced')
            setData(fromDocs(config, months))
          }
        },
        (fatal) => setStatus(fatal ? 'local' : 'error'),
      )
    })
    return () => {
      cancelled = true
      clearTimeout(timer)
      unsub()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /** Write every document that differs from what the store holds; one write at a time per document. */
  const push = (d: BudgetData) => {
    const rem = remoteRef.current
    if (!rem || !ready.current) return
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
        .then(() => rem.write(path, body === null ? null : JSON.parse(body)))
        .then(
          () => {
            pending.current--
            if (!pending.current) setStatus('synced')
          },
          () => {
            pending.current--
            remote.current.delete(path) // force a retry on the next change
            setStatus('error')
          },
        )
      queues.current.set(path, run)
    }
  }

  // Debounced so typing in a field writes once, not on every keystroke.
  useEffect(() => {
    if (!ready.current) return
    const t = setTimeout(() => push(data), 400)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data])

  return status
}
