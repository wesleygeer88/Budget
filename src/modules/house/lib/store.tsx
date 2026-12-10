import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { EMPTY, LISTS, type HouseData, type Kind } from './model'

/**
 * The House store keeps a full copy of the house record in memory. Changes apply here at once
 * and go to the server in order; other people's changes (and the assistant's) arrive by polling
 * a version number.
 */

export type Status = 'loading' | 'ready' | 'offline' | 'error'

export interface Schedule {
  due_date: string
  due_string: string
  recurrence: unknown
}

export interface ChatTurn {
  role: 'user' | 'assistant'
  text: string
  /** Small preview of a photo the person sent (data URL), shown in the chat only. */
  photo?: string
  changes?: string[]
  error?: boolean
}

type Row = { id: string }

interface Store {
  status: Status
  data: HouseData
  toast: string | null
  /** Add a row; returns its new id. `extra` is sent to the server but not kept (e.g. a schedule). */
  create<T extends Row>(kind: Kind, row: Omit<T, 'id'> & { id?: string }, extra?: Record<string, unknown>): string
  patch(kind: Kind, id: string, patch: Record<string, unknown>, extra?: Record<string, unknown>): void
  remove(kind: Kind, id: string): void
  linkTxn(jobId: string, txnId: string): void
  unlinkTxn(jobId: string, txnId: string): void
  searchTxns(q: string): Promise<import('./model').Txn[]>
  chat: ChatTurn[]
  asking: boolean
  ask(text: string, photo?: { media_type: string; data: string; preview: string }): Promise<void>
  clearChat(): void
  nameOf(email: string | null): string
  reload(): void
}

const Ctx = createContext<Store | null>(null)
export const newId = () => crypto.randomUUID()
const CHAT_KEY = 'life-app.house.chat'

async function call(method: string, path: string, body?: unknown): Promise<Record<string, unknown>> {
  const r = await fetch(`/api/house${path}`, {
    method,
    headers: body === undefined ? { accept: 'application/json' } : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const j = (await r.json().catch(() => null)) as Record<string, unknown> | null
  if (!r.ok) throw new Error((j?.error as string) ?? `Error ${r.status}`)
  return j ?? {}
}

function loadChat(): ChatTurn[] {
  try {
    return (JSON.parse(sessionStorage.getItem(CHAT_KEY) ?? '[]') as ChatTurn[]).map(({ photo: _p, ...t }) => t)
  } catch {
    return []
  }
}

export function HouseProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<HouseData>(EMPTY)
  const [status, setStatus] = useState<Status>('loading')
  const [toast, setToast] = useState<string | null>(null)
  const [chat, setChat] = useState<ChatTurn[]>(loadChat)
  const [asking, setAsking] = useState(false)

  const version = useRef(0)
  const queue = useRef<Promise<void>>(Promise.resolve())
  const pending = useRef(0)
  const stale = useRef(false)
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => {
    // Keep the conversation for this browser tab (without photos, which are large).
    sessionStorage.setItem(CHAT_KEY, JSON.stringify(chat.slice(-30).map(({ photo: _p, ...t }) => t)))
  }, [chat])

  const say = useCallback((text: string) => {
    setToast(text)
    clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(null), 5000)
  }, [])

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/house', { headers: { accept: 'application/json' } })
      if (!r.ok || !(r.headers.get('content-type') ?? '').includes('json')) {
        setStatus((s) => (s === 'loading' ? 'offline' : 'error'))
        return
      }
      const j = (await r.json()) as HouseData
      if (pending.current) {
        stale.current = true
        return
      }
      version.current = j.version
      stale.current = false
      setData(j)
      setStatus('ready')
    } catch {
      setStatus((s) => (s === 'loading' ? 'offline' : 'error'))
    }
  }, [])

  useEffect(() => {
    load()
    const poll = async () => {
      if (document.visibilityState !== 'visible' || pending.current) return
      try {
        const r = await fetch('/api/house/version', { headers: { accept: 'application/json' } })
        if (!r.ok) return
        const { version: v } = (await r.json()) as { version: number }
        if (v !== version.current) load()
      } catch {
        /* offline for a moment */
      }
    }
    const t = setInterval(poll, 15000)
    const onVis = () => document.visibilityState === 'visible' && poll()
    document.addEventListener('visibilitychange', onVis)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [load])

  /** Send one change after the ones before it. `refresh` reloads afterwards (server-side effects). */
  const send = useCallback(
    (method: string, path: string, body?: unknown, refresh = false) => {
      pending.current++
      queue.current = queue.current.then(async () => {
        try {
          const r = await call(method, path, body)
          if (typeof r.version === 'number') {
            if (r.version === version.current + 1 && !refresh) version.current = r.version
            else stale.current = true
          }
        } catch (e) {
          stale.current = true
          say(`Couldn't save: ${(e as Error).message}`)
        } finally {
          pending.current--
          if (!pending.current && stale.current) load()
        }
      })
    },
    [load, say],
  )

  const create = useCallback(
    (kind: Kind, row: Record<string, unknown>, extra?: Record<string, unknown>) => {
      const id = (row.id as string) ?? newId()
      const at = new Date().toISOString()
      const full = { ...row, id }
      setData((d) => ({ ...d, [LISTS[kind]]: [...(d[LISTS[kind]] as unknown as Row[]), { created_at: at, updated_at: at, ...full }] }))
      send('POST', `/${kind}`, { ...full, ...extra }, kind === 'maintenance' || !!(full as Record<string, unknown>).budget_category_id)
      return id
    },
    [send],
  ) as Store['create']

  const patch = useCallback(
    (kind: Kind, id: string, p: Record<string, unknown>, extra?: Record<string, unknown>) => {
      setData((d) => ({ ...d, [LISTS[kind]]: (d[LISTS[kind]] as unknown as Row[]).map((r) => (r.id === id ? { ...r, ...p } : r)) }))
      send('PATCH', `/${kind}/${id}`, { ...p, ...extra }, kind === 'maintenance' || 'budget_category_id' in p || 'budget_txn_id' in p)
    },
    [send],
  )

  const remove = useCallback(
    (kind: Kind, id: string) => {
      setData((d) => {
        const next = { ...d, [LISTS[kind]]: (d[LISTS[kind]] as unknown as Row[]).filter((r) => r.id !== id) }
        if (kind === 'places') {
          const up = d.places.find((p) => p.id === id)?.parent_id ?? null
          next.places = next.places.map((p) => (p.parent_id === id ? { ...p, parent_id: up, kind: !up && p.kind === 'spot' ? 'room' : p.kind } : p))
          next.items = next.items.map((i) => (i.place_id === id ? { ...i, place_id: up } : i))
        }
        if (kind === 'items') {
          const it = d.items.find((i) => i.id === id)
          next.items = next.items.map((i) => (i.in_item_id === id ? { ...i, in_item_id: null, place_id: i.place_id ?? it?.place_id ?? null } : i))
          next.facts = next.facts.filter((f) => f.item_id !== id)
        }
        return next
      })
      send('DELETE', `/${kind}/${id}`, undefined, kind === 'maintenance')
    },
    [send],
  )

  const linkTxn = useCallback((jobId: string, txnId: string) => send('POST', `/jobs/${jobId}/txns`, { txn_id: txnId }, true), [send])
  const unlinkTxn = useCallback(
    (jobId: string, txnId: string) => {
      setData((d) => ({ ...d, jobTxns: d.jobTxns.filter((t) => !(t.job_id === jobId && t.txn_id === txnId)) }))
      send('DELETE', `/jobs/${jobId}/txns/${txnId}`)
    },
    [send],
  )

  const searchTxns = useCallback(async (q: string) => {
    const r = await call('GET', `/txns?q=${encodeURIComponent(q)}`)
    return r.txns as import('./model').Txn[]
  }, [])

  const chatRef = useRef(chat)
  chatRef.current = chat
  const ask = useCallback(
    async (text: string, photo?: { media_type: string; data: string; preview: string }) => {
      const history = chatRef.current.filter((t) => !t.error).map(({ role, text: tx }) => ({ role, text: tx }))
      setChat((c) => [...c, { role: 'user', text: text || '(photo)', photo: photo?.preview }])
      setAsking(true)
      try {
        const r = await call('POST', '/ask', { text, history, image: photo ? { media_type: photo.media_type, data: photo.data } : undefined })
        const changes = (r.changes as string[]) ?? []
        setChat((c) => [...c, { role: 'assistant', text: (r.reply as string) ?? '', changes }])
        if (changes.length) load()
      } catch (e) {
        setChat((c) => [...c, { role: 'assistant', text: (e as Error).message, error: true }])
        load()
      } finally {
        setAsking(false)
      }
    },
    [load],
  )
  const clearChat = useCallback(() => setChat([]), [])

  const nameOf = useCallback(
    (email: string | null) => (email ? (data.people.find((p) => p.email === email)?.name ?? email.split('@')[0]) : ''),
    [data.people],
  )

  const value = useMemo<Store>(
    () => ({ status, data, toast, create, patch, remove, linkTxn, unlinkTxn, searchTxns, chat, asking, ask, clearChat, nameOf, reload: load }),
    [status, data, toast, create, patch, remove, linkTxn, unlinkTxn, searchTxns, chat, asking, ask, clearChat, nameOf, load],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useHouse(): Store {
  const s = useContext(Ctx)
  if (!s) throw new Error('useHouse outside HouseProvider')
  return s
}
