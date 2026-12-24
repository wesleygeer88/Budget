import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useConfirm, useToast } from '../../../core/feedback'
import { useServerCopy } from '../../../core/useServerCopy'
import { breaksOf, covers, daysOff } from './derive'
import type { Break, Routine, RoutinesData, Run, RunStep, Step } from './model'
import { follow, runPayload, startPlay, type PlayState } from './player'
import { addDays, hasDay, humanDuration, localDate, minutesOf, shortDay, weekday } from './time'

/**
 * The routines store: a full copy of routines, steps and the last year of runs (see useServerCopy).
 * A routine being played lives only in this browser until it ends.
 */

type NewStep = Partial<Step> & { name: string }
/** A run that just ended, with how each step went. */
export type Ended = { run: Run; steps: RunStep[] }

interface Store {
  status: 'loading' | 'ready' | 'offline'
  data: RoutinesData
  today: string
  stepsOf(routineId: string): Step[]
  addRoutine(r: Partial<Routine> & { name: string }, steps?: NewStep[]): Routine
  updateRoutine(id: string, patch: Partial<Routine>): void
  /** Deleting shows a message with Undo. */
  deleteRoutine(id: string): void
  /** Bring back a deleted routine with its steps and history. */
  restoreRoutine(id: string): void
  duplicateRoutine(id: string): Routine | null
  addStep(routineId: string, s: NewStep, beforeId?: string): Step
  updateStep(id: string, patch: Partial<Step>): void
  deleteStep(id: string): void
  moveStep(id: string, toIndex: number): void
  deleteRun(id: string): void
  /** Days off from some routines for the signed-in person, first and last day included. Shows a message with Undo. */
  takeBreak(ids: string[], from: string, to: string): void
  /** Back to these routines today: a break that covers today ended yesterday. */
  endBreak(ids: string[]): void
  /** Call off one break, past days included. */
  cancelBreak(id: string): void
  /** Display name for an email. */
  nameOf(email: string | null): string
  /** The routine being played in this browser, if any. */
  play: PlayState | null
  setPlay(fn: (p: PlayState) => PlayState): void
  /** Start playing; when another routine is being played, ask first. */
  startRoutine(id: string, onlyStepId?: string): void
  /** Save what was played (finished or stopped part way) and close the player. */
  endPlay(save: boolean): Ended | null
  /** Routines shown for the signed-in person: their own plus everyone's. */
  mine(r: Routine): boolean
}

const EMPTY: RoutinesData = { version: 0, me: null, routines: [], steps: [], runs: [], stepStats: [], people: [], deleted: [], breaks: [] }
const PLAY_KEY = 'life-app.routines.playing'

const Ctx = createContext<Store | null>(null)

export const newId = () => crypto.randomUUID()
const nextPosition = (items: { position: number }[]) => (items.length ? Math.max(...items.map((i) => i.position)) + 1 : 1)

function readPlay(raw: string | null): PlayState | null {
  try {
    return raw ? (JSON.parse(raw) as PlayState) : null
  } catch {
    return null
  }
}
const inOrder = (a: Step, b: Step) => a.position - b.position

function useToday() {
  const [today, setToday] = useState(localDate())
  useEffect(() => {
    const t = setInterval(() => setToday(localDate()), 60000)
    return () => clearInterval(t)
  }, [])
  return today
}

export function RoutinesProvider({ children }: { children: ReactNode }) {
  const { data, setData, latest: dataRef, status, send } = useServerCopy<RoutinesData>('/routines', EMPTY)
  const toast = useToast()
  const confirm = useConfirm()
  const [play, setPlayState] = useState<PlayState | null>(() => readPlay(localStorage.getItem(PLAY_KEY)))
  const today = useToday()
  const playRef = useRef(play)
  playRef.current = play

  useEffect(() => {
    if (play) localStorage.setItem(PLAY_KEY, JSON.stringify(play))
    else localStorage.removeItem(PLAY_KEY)
  }, [play])

  // The app open in two tabs of this browser: both show the same routine playing.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => e.key === PLAY_KEY && setPlayState(readPlay(e.newValue))
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const stepsOf = useCallback((rid: string) => data.steps.filter((s) => s.routine_id === rid).sort(inOrder), [data.steps])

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
        remind_before: 0,
        auto_next: false,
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

  const restoreRoutine = useCallback(
    (id: string) => {
      setData((x) => ({ ...x, deleted: x.deleted.filter((d) => d.id !== id) }))
      // The server still has all of it: reload to show its steps and history again.
      send('POST', `/routines/${id}/restore`, undefined, { reload: true })
    },
    [send],
  )

  const deleteRoutine = useCallback(
    (id: string) => {
      const r = dataRef.current.routines.find((x) => x.id === id)
      if (!r) return
      setData((x) => ({
        ...x,
        routines: x.routines.filter((r) => r.id !== id),
        steps: x.steps.filter((s) => s.routine_id !== id),
        runs: x.runs.map((r) => (r.routine_id === id ? { ...r, routine_id: null } : r)),
        deleted: [{ id, name: r.name, emoji: r.emoji, deleted_at: new Date().toISOString() }, ...x.deleted],
      }))
      send('DELETE', `/routines/${id}`)
      toast(`“${r.name}” deleted`, { action: { label: 'Undo', run: () => restoreRoutine(id) } })
    },
    [restoreRoutine, send, toast],
  )

  const duplicateRoutine = useCallback(
    (id: string) => {
      const d = dataRef.current
      const r = d.routines.find((x) => x.id === id)
      if (!r) return null
      const steps = d.steps.filter((s) => s.routine_id === id).sort(inOrder)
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
      const list = d.steps.filter((x) => x.routine_id === routineId).sort(inOrder)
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
      const step = dataRef.current.steps.find((s) => s.id === id)
      if (!step) return
      setData((x) => ({ ...x, steps: x.steps.filter((s) => s.id !== id) }))
      send('DELETE', `/steps/${id}`)
      const undo = () => {
        setData((x) => ({ ...x, steps: [...x.steps.filter((s) => s.id !== id), step] }))
        send('POST', `/steps/${id}/restore`)
      }
      toast(`“${step.name}” deleted`, { action: { label: 'Undo', run: undo } })
    },
    [send, toast],
  )

  const moveStep = useCallback(
    (id: string, toIndex: number) => {
      const d = dataRef.current
      const step = d.steps.find((s) => s.id === id)
      if (!step) return
      const list = d.steps.filter((s) => s.routine_id === step.routine_id && s.id !== id).sort(inOrder)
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
      const run = dataRef.current.runs.find((r) => r.id === id)
      if (!run) return
      setData((x) => ({ ...x, runs: x.runs.filter((r) => r.id !== id) }))
      send('DELETE', `/runs/${id}`, undefined, { reload: true })
      const undo = () => {
        setData((x) => ({ ...x, runs: [...x.runs.filter((r) => r.id !== id), run].sort((a, b) => b.started_at.localeCompare(a.started_at)) }))
        send('POST', `/runs/${id}/restore`, undefined, { reload: true })
      }
      toast('Run deleted', { action: { label: 'Undo', run: undo } })
    },
    [send, toast],
  )

  /** Reminder messages on the screen, by routine. */
  const nudges = useRef(new Map<string, () => void>())

  /** Breaks on the screen: some go, some come (or come back). */
  const swapBreaks = useCallback((gone: string[], come: Break[]) => {
    const out = new Set([...gone, ...come.map((b) => b.id)])
    setData((x) => ({ ...x, breaks: [...x.breaks.filter((b) => !out.has(b.id)), ...come] }))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  /** “Morning”, or "3 routines". */
  const called = useCallback((ids: string[]) => {
    const [first] = ids
    return ids.length === 1 ? `“${dataRef.current.routines.find((r) => r.id === first)?.name ?? 'Routine'}”` : `${ids.length} routines`
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const takeBreak = useCallback(
    (ids: string[], from: string, to: string) => {
      if (!ids.length) return
      const now = localDate()
      const breaks: Break[] = ids.map((routine_id) => ({ id: newId(), routine_id, who: dataRef.current.me, from_date: from, to_date: to }))
      swapBreaks([], breaks)
      send('POST', '/breaks', { breaks: breaks.map(({ who: _who, ...b }) => b) })
      for (const id of ids) nudges.current.get(id)?.()
      const text =
        from === now && to === now
          ? `${called(ids)} skipped today`
          : to < now
            ? `Days off from ${called(ids)} saved`
            : from > now
              ? `Break from ${called(ids)} from ${shortDay(from)}`
              : `On a break from ${called(ids)} until ${shortDay(to)}`
      const undo = () => {
        swapBreaks(breaks.map((b) => b.id), [])
        for (const b of breaks) send('DELETE', `/breaks/${b.id}`)
      }
      toast(text, { action: { label: 'Undo', run: undo } })
    },
    [called, send, swapBreaks, toast],
  )

  const cancelBreak = useCallback(
    (id: string) => {
      const b = dataRef.current.breaks.find((x) => x.id === id)
      if (!b) return
      swapBreaks([id], [])
      send('DELETE', `/breaks/${id}`)
      const undo = () => {
        swapBreaks([], [b])
        send('POST', `/breaks/${id}/restore`)
      }
      toast(`Break from ${called([b.routine_id])} called off`, { action: { label: 'Undo', run: undo } })
    },
    [called, send, swapBreaks, toast],
  )

  const endBreak = useCallback(
    (ids: string[]) => {
      const now = localDate()
      const yesterday = addDays(now, -1)
      const d = dataRef.current
      const over = d.breaks.filter((b) => ids.includes(b.routine_id) && (!d.me || b.who === d.me) && covers(b, now))
      if (!over.length) return
      const begun = over.filter((b) => b.from_date < now)
      const fresh = over.filter((b) => b.from_date === now)
      swapBreaks(fresh.map((b) => b.id), begun.map((b) => ({ ...b, to_date: yesterday })))
      for (const b of begun) send('PATCH', `/breaks/${b.id}`, { to_date: yesterday })
      for (const b of fresh) send('DELETE', `/breaks/${b.id}`)
      const undo = () => {
        swapBreaks([], over)
        for (const b of begun) send('PATCH', `/breaks/${b.id}`, { to_date: b.to_date })
        for (const b of fresh) send('POST', `/breaks/${b.id}/restore`)
      }
      const back = [...new Set(over.map((b) => b.routine_id))]
      toast(`${called(back)} ${back.length === 1 ? 'is' : 'are'} back on`, { action: { label: 'Undo', run: undo } })
    },
    [called, send, swapBreaks, toast],
  )

  const nameOf = useCallback(
    (email: string | null) => {
      if (!email) return 'Everyone'
      return data.people.find((p) => p.email === email)?.name ?? email.split('@')[0]
    },
    [data.people],
  )

  const setPlay = useCallback((fn: (p: PlayState) => PlayState) => setPlayState((p) => (p ? fn(p) : p)), [])

  const endPlay = useCallback(
    (save: boolean): Ended | null => {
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
      send('POST', '/runs', payload, { reload: true })
      return { run, steps }
    },
    [send],
  )

  const startRoutine = useCallback(
    async (id: string, onlyStepId?: string) => {
      const r = dataRef.current.routines.find((x) => x.id === id)
      if (!r) return
      const playing = playRef.current
      if (playing) {
        const ok = await confirm({
          title: `Stop ${playing.routineName} and start ${r.name}?`,
          text: `You're on step ${playing.results.length + 1} of ${playing.results.length + playing.queue.length}. What you've done so far goes into your history.`,
          confirm: `Start ${r.name}`,
          cancel: 'Keep going',
        })
        if (!ok) return
        endPlay(true)
      }
      const steps = dataRef.current.steps.filter((s) => s.routine_id === id).sort(inOrder)
      if (!steps.length) return void toast('Add a step first')
      nudges.current.get(id)?.()
      setPlayState(startPlay(r, steps, Date.now(), onlyStepId))
    },
    [confirm, endPlay, toast],
  )

  // The routine being played was changed (here or by someone else): the player follows.
  const playing = play?.routineId
  useEffect(() => {
    if (status !== 'ready' || !playing) return
    const r = data.routines.find((x) => x.id === playing)
    if (r) setPlayState((p) => (p?.routineId === r.id ? follow(p, r, stepsOf(r.id), Date.now()) : p))
  }, [status, playing, data.routines, stepsOf])

  const mine = useCallback((r: Routine) => !r.owner || !data.me || r.owner === data.me, [data.me])

  // Reminders: while the app is open, nudge when a scheduled routine's start time comes, or some minutes before it.
  useEffect(() => {
    if (status !== 'ready') return
    const check = () => {
      const d = dataRef.current
      const now = new Date()
      const mins = now.getHours() * 60 + now.getMinutes()
      for (const r of d.routines) {
        if (r.archived || !r.remind || !r.start_time) continue
        if (r.owner && d.me && r.owner !== d.me) continue
        // Minutes until it starts. The reminder for something just after midnight comes the evening before.
        const start = minutesOf(r.start_time)
        const nextDay = start - r.remind_before < 0 && mins >= start - r.remind_before + 1440
        const left = start - mins + (nextDay ? 1440 : 0)
        if (left > r.remind_before || left < -5) continue
        const date = addDays(localDate(now), nextDay ? 1 : 0)
        if (!hasDay(r.days_mask, weekday(date)) || daysOff(breaksOf(d.breaks, r, d.me))(date)) continue
        if (d.runs.some((x) => x.routine_id === r.id && x.local_date === date && (!d.me || x.run_by === d.me))) continue
        if (playRef.current?.routineId === r.id) continue
        const key = `life-app.routines.reminded.${date}.${r.id}`
        if (localStorage.getItem(key)) continue
        localStorage.setItem(key, '1')
        const text = left > 0 ? `${r.emoji} ${r.name} starts in ${humanDuration(left * 60)}` : `${r.emoji} Time for ${r.name}`
        const begin = () => void startRoutine(r.id)
        nudges.current.get(r.id)?.()
        nudges.current.set(r.id, toast(text, { action: { label: 'Start', run: begin }, stay: true }))
        if ('Notification' in window && Notification.permission === 'granted') {
          const n = new Notification(text, { body: r.cue || 'Tap to start', tag: key })
          n.onclick = () => {
            window.focus()
            begin()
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
      stepsOf,
      addRoutine,
      updateRoutine,
      deleteRoutine,
      restoreRoutine,
      duplicateRoutine,
      addStep,
      updateStep,
      deleteStep,
      moveStep,
      deleteRun,
      takeBreak,
      endBreak,
      cancelBreak,
      nameOf,
      play,
      setPlay,
      startRoutine,
      endPlay,
      mine,
    }),
    [status, data, today, stepsOf, addRoutine, updateRoutine, deleteRoutine, restoreRoutine, duplicateRoutine, addStep, updateStep, deleteStep, moveStep, deleteRun, takeBreak, endBreak, cancelBreak, nameOf, play, setPlay, startRoutine, endPlay, mine],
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
