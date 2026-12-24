import type { Outcome, Routine, RunStep, Step } from './model'
import { localDate } from './time'

/**
 * Playing a routine: one step at a time, each with its own timer. The next step only starts
 * when the current one is checked off (or skipped, or put off until later). All of it is
 * plain data so it can be kept in the browser and survive a reload. Times are in ms.
 */

export interface QueuedStep {
  key: string
  step_id: string | null
  name: string
  emoji: string
  notes: string
  planned_sec: number
  /** Time already spent on it before it was put off until later. */
  carried_ms: number
  postponed: boolean
}

export interface PlayState {
  runId: string
  routineId: string | null
  routineName: string
  routineEmoji: string
  localDate: string
  startedAt: number
  /** Current step first. */
  queue: QueuedStep[]
  results: RunStep[]
  stepStartedAt: number
  pausedAt: number | null
  pausedMs: number
  /** Total time paused over the whole run. */
  runPausedMs: number
}

const uid = () => crypto.randomUUID()

export function startPlay(routine: Routine, steps: Step[], now: number, onlyStepId?: string): PlayState {
  const list = onlyStepId ? steps.filter((s) => s.id === onlyStepId) : steps
  return {
    runId: uid(),
    routineId: routine.id,
    routineName: routine.name,
    routineEmoji: routine.emoji,
    localDate: localDate(new Date(now)),
    startedAt: now,
    queue: list.map((s) => ({
      key: uid(),
      step_id: s.id,
      name: s.name,
      emoji: s.emoji,
      notes: s.notes,
      planned_sec: s.duration_sec,
      carried_ms: 0,
      postponed: false,
    })),
    results: [],
    stepStartedAt: now,
    pausedAt: null,
    pausedMs: 0,
    runPausedMs: 0,
  }
}

/** Milliseconds spent on the current step so far. */
export function stepElapsed(p: PlayState, now: number): number {
  const cur = p.queue[0]
  if (!cur) return 0
  return cur.carried_ms + (p.pausedAt ?? now) - p.stepStartedAt - p.pausedMs
}

/** Seconds left on the current step; negative once it runs over. */
export function stepRemaining(p: PlayState, now: number): number {
  const cur = p.queue[0]
  return cur ? cur.planned_sec - stepElapsed(p, now) / 1000 : 0
}

export const isFinished = (p: PlayState) => p.queue.length === 0

/** Planned seconds still ahead (the current step's remaining time plus the rest). */
export function remainingPlanned(p: PlayState, now: number): number {
  if (!p.queue.length) return 0
  return Math.max(0, stepRemaining(p, now)) + p.queue.slice(1).reduce((a, s) => a + Math.max(0, s.planned_sec - s.carried_ms / 1000), 0)
}

/** Seconds ahead (positive) or behind (negative) the plan, counting finished steps and the current one if it has run over. */
export function aheadBy(p: PlayState, now: number): number {
  const done = p.results.reduce((a, r) => a + (r.outcome === 'done' ? r.planned_sec - r.actual_sec : 0), 0)
  const over = Math.min(0, stepRemaining(p, now))
  return done + over
}

function advance(p: PlayState, outcome: Outcome, now: number): PlayState {
  const [cur, ...rest] = p.queue
  if (!cur) return p
  const actual = Math.round(stepElapsed(p, now) / 1000)
  const result: RunStep = {
    id: uid(),
    step_id: cur.step_id,
    name: cur.name,
    emoji: cur.emoji,
    planned_sec: cur.planned_sec,
    actual_sec: actual,
    outcome,
    postponed: cur.postponed,
    notes: cur.notes,
  }
  return { ...unpaused(p, now), queue: rest, results: [...p.results, result], stepStartedAt: now, pausedMs: 0, pausedAt: null }
}

/** Ends a pause (if any), adding it to the run's paused total. */
function unpaused(p: PlayState, now: number): PlayState {
  return p.pausedAt === null ? p : { ...p, runPausedMs: p.runPausedMs + (now - p.pausedAt), pausedAt: null }
}

export const completeStep = (p: PlayState, now: number) => advance(p, 'done', now)
export const skipStep = (p: PlayState, now: number) => advance(p, 'skipped', now)

/** Put the current step off until the end of this run, keeping the time already spent on it. */
export function doLater(p: PlayState, now: number): PlayState {
  const [cur, ...rest] = p.queue
  if (!cur || !rest.length) return p
  const moved = { ...cur, carried_ms: stepElapsed(p, now), postponed: true }
  return { ...unpaused(p, now), queue: [...rest, moved], stepStartedAt: now, pausedMs: 0, pausedAt: null }
}

/** Jump to a step further on. The current step waits right behind it, with the time already spent on it. */
export function jumpTo(p: PlayState, key: string, now: number): PlayState {
  const i = p.queue.findIndex((s) => s.key === key)
  if (i < 1) return p
  const [cur, ...rest] = p.queue
  const waiting = [{ ...cur, carried_ms: stepElapsed(p, now) }, ...rest.filter((s) => s.key !== key)]
  return { ...unpaused(p, now), queue: [p.queue[i], ...waiting], stepStartedAt: now, pausedMs: 0, pausedAt: null }
}

export function pause(p: PlayState, now: number): PlayState {
  return p.pausedAt === null ? { ...p, pausedAt: now } : p
}

export function resume(p: PlayState, now: number): PlayState {
  if (p.pausedAt === null) return p
  return { ...p, pausedMs: p.pausedMs + (now - p.pausedAt), runPausedMs: p.runPausedMs + (now - p.pausedAt), pausedAt: null }
}

/** Give the current step more (or less) time, for this run only. */
export function addTime(p: PlayState, sec: number): PlayState {
  const [cur, ...rest] = p.queue
  if (!cur) return p
  return { ...p, queue: [{ ...cur, planned_sec: Math.max(0, cur.planned_sec + sec) }, ...rest] }
}

/** Go back to the step just finished, putting it in front again with the time it had. */
export function backStep(p: PlayState, now: number): PlayState {
  const last = p.results[p.results.length - 1]
  if (!last) return p
  const cur = p.queue[0]
  const queue: QueuedStep[] = cur ? [{ ...cur, carried_ms: stepElapsed(p, now) }, ...p.queue.slice(1)] : []
  const back: QueuedStep = {
    key: uid(),
    step_id: last.step_id,
    name: last.name,
    emoji: last.emoji,
    notes: last.notes ?? '',
    planned_sec: last.planned_sec,
    carried_ms: last.actual_sec * 1000,
    postponed: last.postponed,
  }
  return { ...unpaused(p, now), queue: [back, ...queue], results: p.results.slice(0, -1), stepStartedAt: now, pausedMs: 0, pausedAt: null }
}

/** The run as the server stores it. Steps not reached when stopping early are kept as not_reached. */
export function runPayload(p: PlayState, now: number) {
  const finished = isFinished(p)
  const steps: RunStep[] = [
    ...p.results.map(({ notes: _notes, ...r }) => r),
    ...p.queue.map((s, i) => ({
      id: uid(),
      step_id: s.step_id,
      name: s.name,
      emoji: s.emoji,
      planned_sec: s.planned_sec,
      // The current step's time so far counts as spent, but it isn't done.
      actual_sec: i === 0 ? Math.round(stepElapsed(p, now) / 1000) : Math.round(s.carried_ms / 1000),
      outcome: 'not_reached' as const,
      postponed: s.postponed,
    })),
  ]
  return {
    id: p.runId,
    routine_id: p.routineId,
    routine_name: p.routineName,
    routine_emoji: p.routineEmoji,
    local_date: p.localDate,
    started_at: new Date(p.startedAt).toISOString(),
    finished_at: new Date(now).toISOString(),
    status: finished ? ('done' as const) : ('partial' as const),
    steps,
  }
}
