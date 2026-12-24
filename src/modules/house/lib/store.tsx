import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { api } from '../../../core/server'
import { useServerCopy } from '../../../core/useServerCopy'
import { EMPTY, LISTS, type HouseData, type Kind } from './model'

/** The House store: a full copy of the house record (see useServerCopy), plus the chat with the assistant. */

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
  status: 'loading' | 'ready' | 'offline'
  data: HouseData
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
}

const Ctx = createContext<Store | null>(null)
export const newId = () => crypto.randomUUID()
const CHAT_KEY = 'life-app.house.chat'

function loadChat(): ChatTurn[] {
  try {
    return (JSON.parse(sessionStorage.getItem(CHAT_KEY) ?? '[]') as ChatTurn[]).map(({ photo: _p, ...t }) => t)
  } catch {
    return []
  }
}

export function HouseProvider({ children }: { children: ReactNode }) {
  const { data, setData, status, send, reload } = useServerCopy<HouseData>('/house', EMPTY)
  const [chat, setChat] = useState<ChatTurn[]>(loadChat)
  const [asking, setAsking] = useState(false)

  useEffect(() => {
    // Keep the conversation for this browser tab (without photos, which are large).
    sessionStorage.setItem(CHAT_KEY, JSON.stringify(chat.slice(-30).map(({ photo: _p, ...t }) => t)))
  }, [chat])

  const create = useCallback(
    (kind: Kind, row: Record<string, unknown>, extra?: Record<string, unknown>) => {
      const id = (row.id as string) ?? newId()
      const at = new Date().toISOString()
      const full = { ...row, id }
      setData((d) => ({ ...d, [LISTS[kind]]: [...(d[LISTS[kind]] as unknown as Row[]), { created_at: at, updated_at: at, ...full }] }))
      send('POST', `/${kind}`, { ...full, ...extra }, { reload: kind === 'maintenance' || !!(full as Record<string, unknown>).budget_category_id })
      return id
    },
    [send],
  ) as Store['create']

  const patch = useCallback(
    (kind: Kind, id: string, p: Record<string, unknown>, extra?: Record<string, unknown>) => {
      setData((d) => ({ ...d, [LISTS[kind]]: (d[LISTS[kind]] as unknown as Row[]).map((r) => (r.id === id ? { ...r, ...p } : r)) }))
      send('PATCH', `/${kind}/${id}`, { ...p, ...extra }, { reload: kind === 'maintenance' || 'budget_category_id' in p || 'budget_txn_id' in p })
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
      send('DELETE', `/${kind}/${id}`, undefined, { reload: kind === 'maintenance' })
    },
    [send],
  )

  const linkTxn = useCallback((jobId: string, txnId: string) => send('POST', `/jobs/${jobId}/txns`, { txn_id: txnId }, { reload: true }), [send])
  const unlinkTxn = useCallback(
    (jobId: string, txnId: string) => {
      setData((d) => ({ ...d, jobTxns: d.jobTxns.filter((t) => !(t.job_id === jobId && t.txn_id === txnId)) }))
      send('DELETE', `/jobs/${jobId}/txns/${txnId}`)
    },
    [send],
  )

  const searchTxns = useCallback(async (q: string) => {
    const r = await api('GET', `/house/txns?q=${encodeURIComponent(q)}`)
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
        const r = await api('POST', '/house/ask', { text, history, image: photo ? { media_type: photo.media_type, data: photo.data } : undefined })
        const changes = (r.changes as string[]) ?? []
        setChat((c) => [...c, { role: 'assistant', text: (r.reply as string) ?? '', changes }])
        if (changes.length) void reload()
      } catch (e) {
        setChat((c) => [...c, { role: 'assistant', text: (e as Error).message, error: true }])
        void reload()
      } finally {
        setAsking(false)
      }
    },
    [reload],
  )
  const clearChat = useCallback(() => setChat([]), [])

  const nameOf = useCallback(
    (email: string | null) => (email ? (data.people.find((p) => p.email === email)?.name ?? email.split('@')[0]) : ''),
    [data.people],
  )

  const value = useMemo<Store>(
    () => ({ status, data, create, patch, remove, linkTxn, unlinkTxn, searchTxns, chat, asking, ask, clearChat, nameOf }),
    [status, data, create, patch, remove, linkTxn, unlinkTxn, searchTxns, chat, asking, ask, clearChat, nameOf],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useHouse(): Store {
  const s = useContext(Ctx)
  if (!s) throw new Error('useHouse outside HouseProvider')
  return s
}
