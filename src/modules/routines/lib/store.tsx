import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Routine, RoutinesData, Run, Step } from './model'
import type { PlayState } from './player'
import { runPayload, startPlay } from './player'
import { hasDay, localDate, minutesOf } from './time'

/**
 * The routines store keeps a full copy of routines, steps and the last year of runs in memory.
 * Changes apply here at once and go to the server in order; other people's changes arrive by
 * polling a version number. A routine being played lives only in this browser until it ends.
 */

export type Status = 'loading' | 'ready' | 'offline' | 'error'

export interface Toast {
  id: number
  text: string
  action?: { label: string; run: () => void }
}

type NewStep = Partial<Step> & { name: string }

interface Store {
  status: Status
  data: RoutinesData
  today: string
  toasts: Toast[]
  toast(text: string, action?: Toast['action']): void
  dismissToast(id: number): void
  stepsOf(routineId: string): Step[]
  addRoutine(r: Partial<Routine> & { name: string }, steps?: NewStep[]): Routine
  updateRoutine(id: string, patch: Partial<Routine>): void
  deleteRoutine(id: string): void
  duplicateRoutine(id: string): Routine | null
  addStep(routineId: string, s: NewStep, beforeId?: string): Step
  updateStep(id: string, patch: Partial<Step>): void
  deleteStep(id: string): void
  moveStep(id: string, toIndex: number): void
  deleteRun(id: string): void
  /** Display name for an email. */
  nameOf(email: string | null): string
  /** The routine being played in this browser, if any. */
  play: PlayState | null
  setPlay(fn: (p: PlayState) => PlayState): void
  startRoutine(id: string, onlyStepId?: string): void
  /** Save what was played (finished or stopped part way) and close the player. */
  endPlay(save: boolean): Run | null
  /** Routines shown for the signed-in person: their own plus everyone's. */
  mine(r: Routine): boolean
}

const EMPTY: RoutinesData = { version: 0, me: null, routines: [], steps: [], runs: [], stepStats: [], people: [] }
const PLAY_KEY = 'life-app.routines.playing'

const Ctx = createContext<Store | null>(null)

export const newId = () => crypto.randomUUID()
const nextPosition = (items: { position: number }[]) => (items.length ? Math.max(...items.map((i) => i.position)) + 1 : 1)

async function call(method: string, path: string, body?: unknown): Promise<{ version?: number }> {
  const r = await fetch(`/api/routines${path}`, {
    method,
    headers: body === undefined ? { accept: 'application/json' } : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!r.ok) throw new Error(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? `Error ${r.status}`)
  return r.json()
}

function loadPlay(): PlayState | null {
  try {
    const raw = localStorage.getItem(PLAY_KEY)
    return raw ? (JSON.parse(raw) as PlayState) : null
  } catch {
    return null
  }
}

function useToday() {
  const [today, setToday] = useState(localDate())
  useEffect(() => {
    const t = setInterval(() => setToday(localDate()), 60000)
    return () => clearInterval(t)
  }, [])
  return today
}

export function RoutinesProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<RoutinesData>(EMPTY)
  const [status, setStatus] = useState<Status>('loading')
  const [toasts, setToasts] = useState<Toast[]>([])
  const [play, setPlayState] = useState<PlayState | null>(loadPlay)
  const today = useToday()

  const version = useRef(0)
  const queue = useRef<Promise<void>>(Promise.resolve())
  const pending = useRef(0)
  const stale = useRef(false)
  const dataRef = useRef(data)
  dataRef.current = data
  const playRef = useRef(play)
  playRef.current = play
  const toastSeq = useRef(0)

  useEffect(() => {
    if (play) localStorage.setItem(PLAY_KEY, JSON.stringify(play))
    else localStorage.removeItem(PLAY_KEY)
  }, [play])

  const toast = useCallback((text: string, action?: Toast['action']) => {
    const id = ++toastSeq.current
    setToasts((ts) => [...ts.slice(-2), { id, text, action }])
    setTimeout(() => setToasts((ts) => ts.filter((t) => t.id !== id)), action ? 15000 : 4000)
  }, [])
  const dismissToast = useCallback((id: number) => setToasts((ts) => ts.filter((t) => t.id !== id)), [])

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/routines', { headers: { accept: 'application/json' } })
      if (!r.ok || !(r.headers.get('content-type') ?? '').includes('json')) {
        setStatus((s) => (s === 'loading' ? 'offline' : 'error'))
        return
      }
      const j = (await r.json()) as RoutinesData
      if (pending.current) {
        stale.current = true
        return
      }
      version.current = j.version
      stale.current = false
      setData({ ...j, runs: j.runs.map((x) => ({ ...x })) })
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
        const r = await fetch('/api/routines/version', { headers: { accept: 'application/json' } })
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

  /** Send one change after the ones before it. */
  const send = useCallback(
    (method: string, path: string, body?: unknown, after?: () => void) => {
      pending.current++
      queue.current = queue.current.then(async () => {
        try {
          const r = await call(method, path, body)
          if (typeof r.version === 'number') {
            if (r.version === version.current + 1) version.current = r.version
            else stale.current = true
          }
          after?.()
        } catch (e) {
          stale.current = true
          toast(`Couldn't save: ${(e as Error).message}`)
        } finally {
          pending.current--
          if (!pending.current && stale.current) load()
        }
      })
    },
    [load, toast],
  )

  const stepsOf = useCallback((rid: string) => data.steps.filter((s) => s.routine_id === rid).sort((a, b) => a.position - b.position), [data.steps])

  const addRoutine = useCallback(
    (r: Partial<Routine> & { name: string }, steps: NewStep[] = []): Routine => {
      const d = dataRef.current
      const at = new Date().toISOString()
      const routine: Routine = {
        id: newId(),
        emoji: '☀️',
        color: 'green',
        position: nextPosition(d.routines),
        cue: '',
        start_time: null,
        days_mask: 0,
        remind: true,
        owner: null,
        archived: false,
        created_by: d.me,
        created_at: at,
        updated_at: at,
        ...r,
      }
      const newSteps: Step[] = steps.map((s, i) => ({ id: newId(), routine_id: routine.id, emoji: '', duration_sec: 300, notes: '', ...s, position: i + 1 }))
      setData((x) => ({ ...x, routines: [...x.routines, routine], steps: [...x.steps, ...newSteps] }))
      const { created_by: _cb, created_at: _ca, updated_at: _ua, ...body } = routine
      send('POST', '/routines', { ...body, steps: newSteps.map(({ routine_id: _r, ...s }) => s) })
      return routine
    },
    [send],
  )

  const updateRoutine = useCallback(
    (id: string, patch: Partial<Routine>) => {
      setData((x) => ({ ...x, routines: x.routines.map((r) => (r.id === id ? { ...r, ...patch, updated_at: new Date().toISOString() } : r)) }))
      send('PATCH', `/routines/${id}`, patch)
    },
    [send],
  )

  const deleteRoutine = useCallback(
    (id: string) => {
      setData((x) => ({
        ...x,
        routines: x.routines.filter((r) => r.id !== id),
        steps: x.steps.filter((s) => s.routine_id !== id),
        runs: x.runs.map((r) => (r.routine_id === id ? { ...r, routine_id: null } : r)),
      }))
      send('DELETE', `/routines/${id}`)
    },
    [send],
  )

  const duplicateRoutine = useCallback(
    (id: string) => {
      const d = dataRef.current
      const r = d.routines.find((x) => x.id === id)
      if (!r) return null
      const steps = d.steps.filter((s) => s.routine_id === id).sort((a, b) => a.position - b.position)
      const { id: _i, position: _p, created_at: _c, updated_at: _u, ...rest } = r
      return addRoutine(
        { ...rest, name: `${r.name} (copy)` },
        steps.map(({ name, emoji, duration_sec, notes }) => ({ name, emoji, duration_sec, notes })),
      )
    },
    [addRoutine],
  )

  const addStep = useCallback(
    (routineId: string, s: NewStep, beforeId?: string): Step => {
      const d = dataRef.current
      const list = d.steps.filter((x) => x.routine_id === routineId).sort((a, b) => a.position - b.position)
      let position = nextPosition(list)
      const at = beforeId ? list.findIndex((x) => x.id === beforeId) : -1
      if (at >= 0) position = at === 0 ? list[0].position - 1 : (list[at - 1].position + list[at].position) / 2
      const step: Step = { id: newId(), routine_id: routineId, emoji: '', duration_sec: 300, notes: '', ...s, position }
      setData((x) => ({ ...x, steps: [...x.steps, step] }))
      send('POST', '/steps', step)
      return step
    },
    [send],
  )

  const updateStep = useCallback(
    (id: string, patch: Partial<Step>) => {
      setData((x) => ({ ...x, steps: x.steps.map((s) => (s.id === id ? { ...s, ...patch } : s)) }))
      send('PATCH', `/steps/${id}`, patch)
    },
    [send],
  )

  const deleteStep = useCallback(
    (id: string) => {
      setData((x) => ({ ...x, steps: x.steps.filter((s) => s.id !== id) }))
      send('DELETE', `/steps/${id}`)
    },
    [send],
  )

  const moveStep = useCallback(
    (id: string, toIndex: number) => {
      const d = dataRef.current
      const step = d.steps.find((s) => s.id === id)
      if (!step) return
      const list = d.steps.filter((s) => s.routine_id === step.routine_id && s.id !== id).sort((a, b) => a.position - b.position)
      const i = Math.max(0, Math.min(toIndex, list.length))
      const before = list[i - 1]?.position
      const after = list[i]?.position
      const position = before === undefined ? (after === undefined ? 1 : after - 1) : after === undefined ? before + 1 : (before + after) / 2
      updateStep(id, { position })
    },
    [updateStep],
  )

  const deleteRun = useCallback(
    (id: string) => {
      setData((x) => ({ ...x, runs: x.runs.filter((r) => r.id !== id) }))
      send('DELETE', `/runs/${id}`)
    },
    [send],
  )

  const nameOf = useCallback(
    (email: string | null) => {
      if (!email) return 'Everyone'
      return data.people.find((p) => p.email === email)?.name ?? email.split('@')[0]
    },
    [data.people],
  )

  const setPlay = useCallback((fn: (p: PlayState) => PlayState) => setPlayState((p) => (p ? fn(p) : p)), [])

  const startRoutine = useCallback(
    (id: string, onlyStepId?: string) => {
      const d = dataRef.current
      const r = d.routines.find((x) => x.id === id)
      if (!r) return
      const steps = d.steps.filter((s) => s.routine_id === id).sort((a, b) => a.position - b.position)
      if (!steps.length) {
        toast('Add a step first')
        return
      }
      setPlayState(startPlay(r, steps, Date.now(), onlyStepId))
    },
    [toast],
  )

  const endPlay = useCallback(
    (save: boolean): Run | null => {
      const p = playRef.current
      setPlayState(null)
      if (!p || !save) return null
      const payload = runPayload(p, Date.now())
      if (!payload.steps.some((s) => s.outcome !== 'not_reached')) return null
      const steps = payload.steps
      const run: Run = {
        id: payload.id,
        routine_id: payload.routine_id,
        routine_name: payload.routine_name,
        routine_emoji: payload.routine_emoji,
        run_by: dataRef.current.me,
        local_date: payload.local_date,
        started_at: payload.started_at,
        finished_at: payload.finished_at,
        status: payload.status,
        planned_sec: steps.reduce((a, s) => a + s.planned_sec, 0),
        actual_sec: steps.reduce((a, s) => a + (s.outcome === 'not_reached' ? 0 : s.actual_sec), 0),
        steps_done: steps.filter((s) => s.outcome === 'done').length,
        steps_skipped: steps.filter((s) => s.outcome === 'skipped').length,
        steps_total: steps.length,
      }
      setData((x) => ({ ...x, runs: [run, ...x.runs] }))
      // Reload afterwards so the time insights include this run.
      send('POST', '/runs', payload, () => {
        stale.current = true
      })
      return run
    },
    [send],
  )

  const mine = useCallback((r: Routine) => !r.owner || !data.me || r.owner === data.me, [data.me])

  // Reminders: while the app is open, nudge when a scheduled routine's start time comes.
  useEffect(() => {
    if (status !== 'ready') return
    const check = () => {
      const d = dataRef.current
      const now = new Date()
      const date = localDate(now)
      const mins = now.getHours() * 60 + now.getMinutes()
      for (const r of d.routines) {
        if (r.archived || !r.remind || !r.start_time || !hasDay(r.days_mask, now.getDay())) continue
        if (r.owner && d.me && r.owner !== d.me) continue
        const start = minutesOf(r.start_time)
        if (mins < start || mins > start + 5) continue
        if (d.runs.some((x) => x.routine_id === r.id && x.local_date === date && (!d.me || x.run_by === d.me))) continue
        if (playRef.current) continue
        const key = `life-app.routines.reminded.${date}.${r.id}`
        if (localStorage.getItem(key)) continue
        localStorage.setItem(key, '1')
        const text = `${r.emoji} Time for ${r.name}`
        toast(text, { label: 'Start', run: () => startRoutine(r.id) })
        if ('Notification' in window && Notification.permission === 'granted') {
          const n = new Notification(text, { body: r.cue || 'Tap to start', tag: key })
          n.onclick = () => {
            window.focus()
            startRoutine(r.id)
          }
        }
      }
    }
    check()
    const t = setInterval(check, 20000)
    return () => clearInterval(t)
  }, [status, toast, startRoutine])

  const value = useMemo<Store>(
    () => ({
      status,
      data,
      today,
      toasts,
      toast,
      dismissToast,
      stepsOf,
      addRoutine,
      updateRoutine,
      deleteRoutine,
      duplicateRoutine,
      addStep,
      updateStep,
      deleteStep,
      moveStep,
      deleteRun,
      nameOf,
      play,
      setPlay,
      startRoutine,
      endPlay,
      mine,
    }),
    [status, data, today, toasts, toast, dismissToast, stepsOf, addRoutine, updateRoutine, deleteRoutine, duplicateRoutine, addStep, updateStep, deleteStep, moveStep, deleteRun, nameOf, play, setPlay, startRoutine, endPlay, mine],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useRoutines(): Store {
  const s = useContext(Ctx)
  if (!s) throw new Error('useRoutines outside RoutinesProvider')
  return s
}

/** Re-render every `ms` (for timers and the clock). */
export function useNow(ms = 1000): number {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(t)
  }, [ms])
  return now
}
