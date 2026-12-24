import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useToast } from '../../../core/feedback'
import { api } from '../../../core/server'
import { useServerCopy } from '../../../core/useServerCopy'
import { todayLocal } from '../../tasks/lib/dates'
import { EMPTY, LISTS, nameOfRow, type Category, type Deleted, type HouseData, type Kind, type Txn } from './model'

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
/** Who added or changed a row and when: filled in here. */
type Stamp = 'created_at' | 'created_by' | 'updated_at' | 'updated_by'

interface Store {
  status: 'loading' | 'ready' | 'offline'
  data: HouseData
  /** Add a row; returns its new id. `extra` is sent to the server but not kept (e.g. a schedule). */
  create<T extends Row>(kind: Kind, row: Omit<T, 'id' | Stamp> & { id?: string }, extra?: Record<string, unknown>): string
  patch(kind: Kind, id: string, patch: object, extra?: Record<string, unknown>): void
  /** Delete something, with Undo. What was in a room, shelf or bin moves up one level. */
  remove(kind: Kind, id: string): void
  /** Bring back something from Recently deleted. */
  restore(d: Deleted): void
  linkTxn(jobId: string, txnId: string): void
  unlinkTxn(jobId: string, txnId: string): void
  searchTxns(q: string): Promise<Txn[]>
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

/** Only what was changed since a window opened, so two people editing the same thing both keep their changes. */
export const changes = <T extends object>(was: Partial<T>, now: Partial<T>) =>
  Object.fromEntries(Object.entries(now).filter(([k, v]) => (v ?? null) !== (was[k as keyof T] ?? null))) as Partial<T>

/** The thing whose window is open: one that was clicked, a new one, or the one in the address (?open=…), as it was then. */
export function useOpen<T extends Row>(rows: T[]): [Partial<T> | null, (row: Partial<T> | null) => void] {
  const [params, setParams] = useSearchParams()
  const [clicked, setClicked] = useState<Partial<T> | null>(null)
  const id = params.get('open')
  const linked = useRef<T | undefined>(undefined)
  if (linked.current?.id !== id) linked.current = rows.find((r) => r.id === id)
  const open = (row: Partial<T> | null) => {
    setClicked(row)
    if (id) setParams({}, { replace: true })
  }
  return [clicked ?? linked.current ?? null, open]
}

export function HouseProvider({ children }: { children: ReactNode }) {
  const { data, setData, latest, status, send, reload } = useServerCopy<HouseData>('/house', EMPTY, undefined, ['/tasks', '/budget'])
  const toast = useToast()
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
      const { me } = latest.current
      const full = { ...row, id }
      setData((d) => ({ ...d, [LISTS[kind]]: [...(d[LISTS[kind]] as Row[]), { created_at: at, created_by: me, updated_at: at, updated_by: me, ...full }] }))
      send('POST', `/${kind}`, { ...full, ...extra }, { reload: kind === 'maintenance' || !!row.budget_category_id })
      return id
    },
    [latest, send, setData],
  ) as Store['create']

  const patch = useCallback(
    (kind: Kind, id: string, p: object, extra?: Record<string, unknown>) => {
      if (!Object.keys({ ...p, ...extra }).length) return
      setData((d) => ({ ...d, [LISTS[kind]]: (d[LISTS[kind]] as Row[]).map((r) => (r.id === id ? { ...r, ...p } : r)) }))
      send('PATCH', `/${kind}/${id}`, { ...p, ...extra }, { reload: kind === 'maintenance' || 'budget_category_id' in p || 'budget_txn_id' in p })
    },
    [send, setData],
  )

  const remove = useCallback(
    (kind: Kind, id: string) => {
      const was = latest.current
      const row = (was[LISTS[kind]] as Row[]).find((r) => r.id === id)
      if (!row) return
      const name = nameOfRow(row)
      setData((d) => withoutRow(d, kind, id))
      send('DELETE', `/${kind}/${id}`, undefined, { reload: true })
      const inside = (kind === 'places' && [...was.places.filter((p) => p.parent_id === id), ...was.items.filter((i) => i.place_id === id)].length > 0) || (kind === 'items' && was.items.some((i) => i.in_item_id === id))
      toast(`“${name}” deleted${inside ? '. What was in it is still here.' : ''}`, {
        action: {
          label: 'Undo',
          run() {
            if (kind === 'categories') {
              // A category is really gone, so it's made again and put back on its things.
              const { name: n, position } = row as Category
              create<Category>('categories', { id, name: n, position })
              for (const i of was.items) if (i.category_id === id) patch('items', i.id, { category_id: id })
              return
            }
            setData((d) => putBack(d, was, withoutRow(was, kind, id)))
            send('POST', `/${kind}/${id}/restore`, undefined, { reload: true })
          },
        },
      })
    },
    [create, latest, patch, send, setData, toast],
  )
  const restore = useCallback(
    (d: Deleted) => {
      setData((x) => ({ ...x, deleted: x.deleted.filter((y) => y.id !== d.id) }))
      send('POST', `/${d.kind}/${d.id}/restore`, undefined, { reload: true })
      toast(`“${d.name}” is back`)
    },
    [send, setData, toast],
  )

  const linkTxn = useCallback((jobId: string, txnId: string) => send('POST', `/jobs/${jobId}/txns`, { txn_id: txnId }, { reload: true }), [send])
  const unlinkTxn = useCallback(
    (jobId: string, txnId: string) => {
      setData((d) => ({ ...d, jobTxns: d.jobTxns.filter((t) => !(t.job_id === jobId && t.txn_id === txnId)) }))
      send('DELETE', `/jobs/${jobId}/txns/${txnId}`)
    },
    [send, setData],
  )

  const searchTxns = useCallback(async (q: string) => (await api<{ txns: Txn[] }>('GET', `/house/txns?q=${encodeURIComponent(q)}`)).txns, [])

  const chatRef = useRef(chat)
  chatRef.current = chat
  const ask = useCallback(
    async (text: string, photo?: { media_type: string; data: string; preview: string }) => {
      const history = chatRef.current.filter((t) => !t.error).map(({ role, text: tx }) => ({ role, text: tx }))
      setChat((c) => [...c, { role: 'user', text: text || '(photo)', photo: photo?.preview }])
      setAsking(true)
      try {
        const r = await api('POST', '/house/ask', { text, history, today: todayLocal(), image: photo ? { media_type: photo.media_type, data: photo.data } : undefined })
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
    () => ({ status, data, create, patch, remove, restore, linkTxn, unlinkTxn, searchTxns, chat, asking, ask, clearChat, nameOf }),
    [status, data, create, patch, remove, restore, linkTxn, unlinkTxn, searchTxns, chat, asking, ask, clearChat, nameOf],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

/** The house without one row, as the server will show it: what was in a deleted place or bin is one level up. */
function withoutRow(d: HouseData, kind: Kind, id: string): HouseData {
  const next = { ...d, [LISTS[kind]]: (d[LISTS[kind]] as Row[]).filter((r) => r.id !== id) } as HouseData
  if (kind === 'places') {
    const up = d.places.find((p) => p.id === id)?.parent_id ?? null
    next.places = next.places.map((p) => (p.parent_id === id ? { ...p, parent_id: up, kind: !up && p.kind === 'spot' ? 'room' : p.kind } : p))
    for (const list of ['items', 'facts', 'maintenance', 'jobs'] as const)
      next[list] = (next[list] as (Row & { place_id: string | null })[]).map((r) => (r.place_id === id ? { ...r, place_id: up } : r)) as never
  }
  if (kind === 'items') {
    const bin = d.items.find((i) => i.id === id)
    next.items = next.items.map((i) => (i.in_item_id === id ? { ...i, in_item_id: bin?.in_item_id ?? null, place_id: i.place_id ?? bin?.place_id ?? null } : i))
    next.facts = next.facts.filter((f) => f.item_id !== id)
    next.jobs = next.jobs.map((j) => (j.item_id === id ? { ...j, item_id: null, item_was: bin?.name } : j))
  }
  if (kind === 'contacts') {
    const name = d.contacts.find((c) => c.id === id)?.name
    next.jobs = next.jobs.map((j) => (j.contact_id === id ? { ...j, contact_id: null, contact_was: name } : j))
  }
  if (kind === 'categories') next.items = next.items.map((i) => (i.category_id === id ? { ...i, category_id: null } : i))
  return next
}

/** Undo a change: put back the rows that differ between `was` and `then`. */
function putBack(d: HouseData, was: HouseData, then: HouseData): HouseData {
  const next = { ...d }
  for (const list of Object.values(LISTS)) {
    if (was[list] === then[list]) continue
    const kept = new Set(then[list] as Row[])
    const old = new Map((was[list] as Row[]).filter((r) => !kept.has(r)).map((r) => [r.id, r]))
    const rest = (d[list] as Row[]).filter((r) => !old.has(r.id))
    next[list] = [...rest, ...old.values()] as never
  }
  return next
}

export function useHouse(): Store {
  const s = useContext(Ctx)
  if (!s) throw new Error('useHouse outside HouseProvider')
  return s
}
