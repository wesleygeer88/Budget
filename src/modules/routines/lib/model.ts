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
  /** Email of the person it is for, or null for everyone. */
  owner: string | null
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
  /** The step's notes, while the routine is being played (not saved with the run). */
  notes?: string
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
