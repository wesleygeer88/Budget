import { useCallback, useEffect, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from 'react'
import { useToast } from './feedback'
import { api, countSaving, Stumbled, Unreachable } from './server'

interface Change {
  method: string
  path: string
  body?: unknown
  /** Reload afterwards: the server changes more than what was sent. */
  reload?: boolean
}

export interface ServerCopy<T> {
  data: T
  setData: Dispatch<SetStateAction<T>>
  /** The newest data, for code that runs between renders. */
  latest: RefObject<T>
  status: 'loading' | 'ready' | 'offline'
  /** Send one change, after the ones before it. */
  send(method: string, path: string, body?: unknown, o?: { reload?: boolean }): void
  /** Don't replace the data with the server's until the returned function is called (someone is typing in it). */
  hold(): () => void
  reload(): Promise<void>
}

const CHECK_EVERY = 15_000
const RETRY_EVERY = 5_000
/** How often one change is sent when the server keeps stumbling over it, before saying it couldn't be saved. */
const TRIES = 4

/**
 * A section's data, kept in memory and in step with the server. Changes show here at once and go to the server in
 * order. With no connection they wait (in this browser, so closing the app doesn't lose them) and go out when it's
 * back. Other people's changes arrive by checking a version number every 15 seconds and when you come back to the app.
 * `follows` names sections whose changes show here too (House shows upkeep from Tasks): it checks right after they save.
 */
export function useServerCopy<T extends { version: number }>(base: string, empty: T, onLoad?: (data: T) => void, follows?: readonly string[]): ServerCopy<T> {
  const toast = useToast()
  const [data, setData] = useState<T>(empty)
  const [status, setStatus] = useState<ServerCopy<T>['status']>('loading')
  const latest = useRef(data)
  latest.current = data
  /** The server's version we have; none until the first load. */
  const version = useRef(-1)
  const stale = useRef(false)
  const key = `life-app.unsent${base}`
  const waiting = useRef<Change[]>(null!)
  waiting.current ??= readWaiting(key)
  const sending = useRef(false)
  const holds = useRef(0)
  const loaded = useRef(onLoad)
  loaded.current = onLoad
  const followed = useRef(follows)
  followed.current = follows
  const busy = useCallback(() => waiting.current.length > 0 || holds.current > 0, [])
  /** Keep the "Saving… / Saved" sign right. */
  const shown = useRef(false)
  const sign = useCallback((on: boolean) => {
    if (on === shown.current) return
    shown.current = on
    countSaving(on ? 1 : -1)
  }, [])
  useEffect(() => () => sign(false), [sign])

  const load = useCallback(async () => {
    try {
      const j = await api<T>('GET', base)
      if (busy()) {
        stale.current = true
        return
      }
      version.current = j.version
      stale.current = false
      setData(j)
      setStatus('ready')
      loaded.current?.(j)
    } catch {
      setStatus((s) => (s === 'loading' ? 'offline' : s))
    }
  }, [base, busy])

  /** Once everything is sent, fetch what changed on the server meanwhile. */
  const settle = useCallback(() => {
    sign(busy())
    if (!busy() && stale.current) void load()
  }, [busy, load, sign])

  const flush = useCallback(async () => {
    if (sending.current || !waiting.current.length) return
    sending.current = true
    let tries = 1
    while (waiting.current.length) {
      const c = waiting.current[0]
      try {
        const r = await api<{ version?: number }>(c.method, base + c.path, c.body)
        if (!c.reload && r.version === version.current + 1) version.current = r.version
        else if (c.reload || typeof r.version === 'number') stale.current = true
      } catch (e) {
        if (e instanceof Unreachable) break
        if (e instanceof Stumbled && tries < TRIES) {
          await new Promise((again) => setTimeout(again, tries++ * 1000))
          continue
        }
        stale.current = true
        toast(`Couldn't save: ${(e as Error).message}`, { bad: true })
      }
      tries = 1
      waiting.current = waiting.current.slice(1)
      writeWaiting(key, waiting.current)
    }
    sending.current = false
    settle()
    if (!waiting.current.length) window.dispatchEvent(new CustomEvent(SAVED, { detail: base }))
  }, [base, key, settle, toast])

  const send = useCallback<ServerCopy<T>['send']>(
    (method, path, body, o) => {
      waiting.current = [...waiting.current, { method, path, body, reload: o?.reload }]
      writeWaiting(key, waiting.current)
      sign(true)
      void flush()
    },
    [flush, key, sign],
  )

  const hold = useCallback(() => {
    holds.current++
    sign(true)
    let held = true
    return () => {
      if (!held) return
      held = false
      holds.current--
      settle()
    }
  }, [settle, sign])

  useEffect(() => {
    void flush().then(load)
    const check = async () => {
      if (document.visibilityState !== 'visible') return
      if (waiting.current.length) return void flush()
      try {
        const r = await api<{ version: number }>('GET', `${base}/version`)
        if (r.version !== version.current) void load()
      } catch {
        /* ConnectionBar shows it */
      }
    }
    const checking = setInterval(check, CHECK_EVERY)
    const retrying = setInterval(() => waiting.current.length && void flush(), RETRY_EVERY)
    document.addEventListener('visibilitychange', check)
    const onSaved = (e: Event) => void (followed.current?.includes((e as CustomEvent<string>).detail) && check())
    window.addEventListener('online', check)
    window.addEventListener(TRY_AGAIN, check)
    window.addEventListener(SAVED, onSaved)
    return () => {
      clearInterval(checking)
      clearInterval(retrying)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('online', check)
      window.removeEventListener(TRY_AGAIN, check)
      window.removeEventListener(SAVED, onSaved)
    }
  }, [base, flush, load])

  return { data, setData, latest, status, send, hold, reload: load }
}

/** Ask every section to try the server again now (the button in ConnectionBar). */
export const TRY_AGAIN = 'life-app:try-again'
/** A section has sent all its changes; `detail` says which. */
const SAVED = 'life-app:saved'

function readWaiting(key: string): Change[] {
  try {
    return JSON.parse(localStorage.getItem(key) ?? '[]') as Change[]
  } catch {
    return []
  }
}
function writeWaiting(key: string, list: Change[]) {
  try {
    if (list.length) localStorage.setItem(key, JSON.stringify(list))
    else localStorage.removeItem(key)
  } catch {
    /* storage is full or off: the changes still wait in memory */
  }
}
