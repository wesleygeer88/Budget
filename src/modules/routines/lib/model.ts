export interface Routine {
  id: string
  name: string
  emoji: string
  color: string
  position: number
  /** What comes right before it, e.g. "After waking up". */
  cue: string
  /** HH:MM or null for "any time". */
  start_time: string | null
  /** Scheduled days as bits: 1 = Sunday ... 64 = Saturday. */
  days_mask: number
  remind: boolean
  /** How many minutes before the start time the reminder comes. */
  remind_before: number
  /** When a step's time is up, the next one starts by itself. */
  auto_next: boolean
  /** Email of the person it is for, or null for everyone. */
  owner: string | null
  /** For everyone's: done for all of us as soon as one of us did it. */
  either: boolean
  archived: boolean
  created_by: string | null
  created_at: string
  updated_at: string
}

export interface Step {
  id: string
  routine_id: string
  name: string
  emoji: string
  duration_sec: number
  notes: string
  position: number
}

/** Days one person isn't doing a routine: a skipped day or a vacation. They don't break a streak or count as missed. */
export interface Break {
  id: string
  routine_id: string
  /** Email of the person whose days off these are. */
  who: string | null
  from_date: string
  to_date: string
}

export type RunStatus = 'done' | 'partial'
export type Outcome = 'done' | 'skipped' | 'not_reached'

export interface Run {
  id: string
  routine_id: string | null
  routine_name: string
  routine_emoji: string
  run_by: string | null
  local_date: string
  started_at: string
  finished_at: string
  status: RunStatus
  planned_sec: number
  actual_sec: number
  steps_done: number
  steps_skipped: number
  steps_total: number
}

export interface RunStep {
  id: string
  step_id: string | null
  name: string
  emoji: string
  planned_sec: number
  actual_sec: number
  outcome: Outcome
  postponed: boolean
  /** The step's notes, and its length in the routine, while it's being played (not saved with the run). */
  notes?: string
  base_sec?: number
}

export interface StepStat {
  step_id: string
  times: number
  skipped: number
  avg_sec: number | null
  best_sec: number | null
}

export interface Person {
  email: string
  name: string
}

/** A routine deleted in the last 30 days. */
export interface DeletedRoutine {
  id: string
  name: string
  emoji: string
  deleted_at: string
}

export interface RoutinesData {
  version: number
  me: string | null
  routines: Routine[]
  steps: Step[]
  runs: Run[]
  stepStats: StepStat[]
  people: Person[]
  deleted: DeletedRoutine[]
  breaks: Break[]
}

export const COLORS: Record<string, string> = {
  green: '#3f9a6b',
  teal: '#2b9aa0',
  blue: '#3d7fd6',
  violet: '#8a5cd1',
  pink: '#d3589a',
  red: '#d1453b',
  orange: '#e07b28',
  yellow: '#d9a21e',
  gray: '#808080',
}
