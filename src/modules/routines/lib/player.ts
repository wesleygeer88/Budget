import type { Outcome, Routine, Run, RunStep, Step } from './model'
import { localDate } from './time'

/**
 * Playing a routine: one step at a time, each with its own timer. The next step starts when the
 * current one is checked off (or skipped, or put off until later), or by itself when its time is up
 * if the routine is set to. All of it is plain data so it can be kept in the browser and survive a
 * reload. Times are in ms.
 */

export interface QueuedStep {
  key: string
  step_id: string | null
  name: string
  emoji: string
  notes: string
  planned_sec: number
  /** Its length in the routine, without minutes added during this run. */
  base_sec?: number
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
  /** Set when steps follow each other by themselves: since when. A step that was already over time then waits for Done. */
  autoFrom?: number | null
  /** Playing one step of a routine that has more: that isn't the routine done. */
  only?: boolean
}

const uid = () => crypto.randomUUID()

const queued = (s: Step): QueuedStep => ({
  key: uid(),
  step_id: s.id,
  name: s.name,
  emoji: s.emoji,
  notes: s.notes,
  planned_sec: s.duration_sec,
  base_sec: s.duration_sec,
  carried_ms: 0,
  postponed: false,
})

export function startPlay(routine: Routine, steps: Step[], now: number, onlyStepId?: string): PlayState {
  const list = onlyStepId ? steps.filter((s) => s.id === onlyStepId) : steps
  return {
    runId: uid(),
    routineId: routine.id,
    routineName: routine.name,
    routineEmoji: routine.emoji,
    localDate: localDate(new Date(now)),
    startedAt: now,
    queue: list.map(queued),
    results: [],
    stepStartedAt: now,
    pausedAt: null,
    pausedMs: 0,
    runPausedMs: 0,
    autoFrom: routine.auto_next ? now : null,
    only: !!onlyStepId && steps.length > 1,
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

/** What the current step's clock shows, in seconds: counting down, below zero once it's over time. A step without a set time counts up. */
export function stepClock(p: PlayState, now: number): { sec: number; over: boolean; untimed: boolean } {
  const untimed = p.queue[0]?.planned_sec === 0
  const left = stepRemaining(p, now)
  return { sec: untimed ? -left : left, over: !untimed && left < 0, untimed }
}

export const isFinished = (p: PlayState) => p.queue.length === 0

/** Planned seconds still ahead (the current step's remaining time plus the rest). */
export function remainingPlanned(p: PlayState, now: number): number {
  if (!p.queue.length) return 0
  return Math.max(0, stepRemaining(p, now)) + p.queue.slice(1).reduce((a, s) => a + Math.max(0, s.planned_sec - s.carried_ms / 1000), 0)
}

/** Seconds ahead (positive) or behind (negative) the plan, counting finished steps and the current one if it has run over. Steps without a set time don't count. */
export function aheadBy(p: PlayState, now: number): number {
  const done = p.results.reduce((a, r) => a + (r.outcome === 'done' && r.planned_sec ? r.planned_sec - r.actual_sec : 0), 0)
  const { sec, over } = stepClock(p, now)
  return done + (over ? sec : 0)
}

function advance(p: PlayState, outcome: Outcome, now: number): PlayState {
  const [cur, ...rest] = p.queue
  if (!cur) return p
  const actual = Math.round(stepElapsed(p, now) / 1000)
  const result: RunStep = {
    id: cur.key,
    step_id: cur.step_id,
    name: cur.name,
    emoji: cur.emoji,
    planned_sec: cur.planned_sec,
    actual_sec: actual,
    outcome,
    postponed: cur.postponed,
    notes: cur.notes,
    base_sec: cur.base_sec,
  }
  return { ...unpaused(p, now), queue: rest, results: [...p.results, result], stepStartedAt: now, pausedMs: 0, pausedAt: null }
}

/** Ends a pause (if any), adding it to the run's paused total. */
function unpaused(p: PlayState, now: number): PlayState {
  return p.pausedAt === null ? p : { ...p, runPausedMs: p.runPausedMs + (now - p.pausedAt), pausedAt: null }
}

export const completeStep = (p: PlayState, now: number) => advance(p, 'done', now)
export const skipStep = (p: PlayState, now: number) => advance(p, 'skipped', now)

/** When the current step's time is up, at its present pace; null while paused or when it has no time. */
export function upAt(p: PlayState, now: number): number | null {
  return p.queue.length && p.queue[0].planned_sec > 0 && p.pausedAt === null ? now + stepRemaining(p, now) * 1000 : null
}

/**
 * When steps follow each other by themselves: each step whose time ran out is done as of that moment, also when
 * the phone was asleep for several of them. A step with no time, or gone back to after its time was up, waits for Done.
 */
export function catchUp(p: PlayState, now: number): PlayState {
  let s = p
  while (s.autoFrom != null) {
    const at = upAt(s, now)
    if (at === null || at > now || at <= Math.max(s.stepStartedAt, s.autoFrom)) break
    s = completeStep(s, at)
  }
  return s
}

/**
 * The routine was changed while it's being played: names, icons, notes, lengths and the order of the steps still to
 * come follow, new steps join in and deleted ones go. The step being done stays, and minutes added to it are kept.
 */
export function follow(p: PlayState, routine: Pick<Routine, 'name' | 'emoji' | 'auto_next'>, steps: Step[], now: number): PlayState {
  const [cur, ...rest] = p.queue
  if (!cur) return p
  const place = new Map(steps.map((s, i) => [s.id, i]))
  const same = (q: QueuedStep): QueuedStep => {
    const s = steps[place.get(q.step_id ?? '') ?? -1]
    const base = q.base_sec ?? q.planned_sec
    if (!s || (s.name === q.name && s.emoji === q.emoji && s.notes === q.notes && s.duration_sec === base)) return q
    return { ...q, name: s.name, emoji: s.emoji, notes: s.notes, planned_sec: Math.max(0, q.planned_sec + s.duration_sec - base), base_sec: s.duration_sec }
  }
  const kept = rest.filter((q) => !q.step_id || place.has(q.step_id))
  const here = new Set([...p.queue, ...p.results].map((x) => x.step_id))
  const added = p.only ? [] : steps.filter((s) => !here.has(s.id)).map(queued)
  const at = (q: QueuedStep) => place.get(q.step_id ?? '') ?? steps.length
  const queue = [
    same(cur),
    ...[...kept.filter((q) => !q.postponed), ...added].sort((a, b) => at(a) - at(b)).map(same),
    ...kept.filter((q) => q.postponed).map(same),
  ]
  const autoFrom = !routine.auto_next ? null : (p.autoFrom ?? now)
  const unchanged = queue.length === p.queue.length && queue.every((q, i) => q === p.queue[i])
  if (unchanged && routine.name === p.routineName && routine.emoji === p.routineEmoji && autoFrom === (p.autoFrom ?? null)) return p
  return { ...p, routineName: routine.name, routineEmoji: routine.emoji, autoFrom, queue: unchanged ? p.queue : queue }
}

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
    base_sec: last.base_sec,
    carried_ms: last.actual_sec * 1000,
    postponed: last.postponed,
  }
  return { ...unpaused(p, now), queue: [back, ...queue], results: p.results.slice(0, -1), stepStartedAt: now, pausedMs: 0, pausedAt: null }
}

/** What the server stores of a run. */
export type RunPayload = Pick<Run, 'id' | 'routine_id' | 'routine_name' | 'routine_emoji' | 'local_date' | 'started_at' | 'finished_at' | 'status'> & { steps: RunStep[] }

/** A finished run without times, for a routine that was done without playing it. Its steps don't count in the averages. */
export function byHandPayload(r: Routine, steps: Step[], date: string, at: Date): RunPayload {
  return {
    id: crypto.randomUUID(),
    routine_id: r.id,
    routine_name: r.name,
    routine_emoji: r.emoji,
    local_date: date,
    started_at: at.toISOString(),
    finished_at: at.toISOString(),
    status: 'done',
    steps: steps.map((s) => ({ id: crypto.randomUUID(), step_id: null, name: s.name, emoji: s.emoji, planned_sec: s.duration_sec, actual_sec: 0, outcome: 'done', postponed: false })),
  }
}

/** The run as it shows in the lists, before the server has it. */
export function runOf({ steps, ...run }: RunPayload, run_by: string | null): Run {
  return {
    ...run,
    run_by,
    planned_sec: steps.reduce((a, s) => a + s.planned_sec, 0),
    actual_sec: steps.reduce((a, s) => a + (s.outcome === 'not_reached' ? 0 : s.actual_sec), 0),
    steps_done: steps.filter((s) => s.outcome === 'done').length,
    steps_skipped: steps.filter((s) => s.outcome === 'skipped').length,
    steps_total: steps.length,
  }
}

/** The run as the server stores it. Steps not reached when stopping early are kept as not_reached. */
export function runPayload(p: PlayState, now: number): RunPayload {
  const finished = isFinished(p)
  const steps: RunStep[] = [
    ...p.results.map(({ notes: _notes, base_sec: _base, ...r }) => r),
    ...p.queue.map((s, i): RunStep => ({
      id: s.key,
      step_id: s.step_id,
      name: s.name,
      emoji: s.emoji,
      planned_sec: s.planned_sec,
      // The current step's time so far counts as spent, but it isn't done.
      actual_sec: i === 0 ? Math.round(stepElapsed(p, now) / 1000) : Math.round(s.carried_ms / 1000),
      outcome: 'not_reached',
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
    // The last step may have ended by itself a while ago.
    finished_at: new Date(finished ? p.stepStartedAt : now).toISOString(),
    status: finished && !p.only ? 'done' : 'partial',
    steps,
  }
}
