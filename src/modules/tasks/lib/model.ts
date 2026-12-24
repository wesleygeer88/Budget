import type { Recurrence } from './dates'

export type Priority = 1 | 2 | 3 | 4

export interface Project {
  id: string
  name: string
  color: string
  position: number
  /** The project it's inside of. */
  parent_id: string | null
  favorite: boolean
  archived: boolean
}

export interface Section {
  id: string
  /** null = Inbox */
  project_id: string | null
  name: string
  position: number
}

export interface Label {
  id: string
  name: string
  color: string
  position: number
  favorite: boolean
}

/** A saved filter; see filter.ts for what `query` can say. */
export interface Filter extends Label {
  query: string
}

export interface Task {
  id: string
  content: string
  description: string
  /** null = Inbox */
  project_id: string | null
  section_id: string | null
  parent_id: string | null
  position: number
  /** 1 = most urgent, 4 = none (like the familiar p1-p4). */
  priority: Priority
  due_date: string | null
  due_time: string | null
  due_string: string | null
  recurrence: Recurrence | null
  /** The day it has to be done by; due_date is the day it's planned for. */
  deadline: string | null
  labels: string[]
  assignee: string | null
  completed_at: string | null
  created_by: string | null
  updated_by: string | null
  created_at: string
  updated_at: string
}

export interface Completion {
  id: string
  task_id: string
  content: string
  project_id: string | null
  completed_at: string
  completed_by: string | null
  prev_due_date: string | null
  prev_due_time: string | null
  /** Sub-tasks that were checked off along with it. */
  closed_ids: string[]
  /** Sub-tasks of a repeating task that opened again for next time, with when they had been checked off. */
  reopened: [id: string, completed_at: string][]
}

export interface Comment {
  id: string
  task_id: string
  text: string
  created_by: string | null
  created_at: string
  edited_at: string | null
}

/** How many completed tasks come at a time (the same number as in worker/tasks.ts). */
export const COMPLETED_PAGE = 300

/** Something deleted, with everything that went with it. */
export interface Deletion {
  id: string
  kind: 'task' | 'section' | 'project'
  name: string
  deleted_by: string | null
  deleted_at: string
}

export interface Person {
  email: string
  name: string
}

/** What you chose for yourself under Goals and reminders. */
export interface Settings {
  /** How many tasks to finish a day and a week; 0 = no goal. */
  daily_goal: number
  weekly_goal: number
  /** Days that don't break your streak, a bit per day (see core/days.ts). */
  days_off: number
  /** Every task with a time reminds this many minutes before it; null = only the ones you add a reminder to. */
  remind_before: number | null
}

/** A reminder you put on a task: so many minutes before its time, or at a day and time of its own. */
export interface TaskReminder {
  id: string
  task_id: string
  minutes: number | null
  /** YYYY-MM-DDTHH:MM */
  at: string | null
}

export interface TasksData {
  version: number
  me: string | null
  projects: Project[]
  sections: Section[]
  labels: Label[]
  filters: Filter[]
  tasks: Task[]
  completions: Completion[]
  comments: Comment[]
  people: Person[]
  /** How you like to see each list; see arrange.ts. */
  views: Record<string, Partial<ViewOptions>>
  settings: Settings
  /** Yours; the other person has their own. */
  reminders: TaskReminder[]
  /** The last 30 days. */
  deletions: Deletion[]
}

export type GroupBy = 'none' | 'date' | 'deadline' | 'priority' | 'label' | 'person' | 'project'
export type SortBy = 'usual' | 'name' | 'date' | 'deadline' | 'priority' | 'person' | 'added'
/** How a list is shown: the choices under Display. */
export interface ViewOptions {
  layout: 'list' | 'board'
  group: GroupBy
  sort: SortBy
  /** Last to first. */
  desc: boolean
  /** Also show what's completed (the last 30 days). */
  done: boolean
}

export const COLORS: { id: string; name: string; hex: string }[] = [
  { id: 'gray', name: 'Gray', hex: '#8a8a85' },
  { id: 'red', name: 'Red', hex: '#d1453b' },
  { id: 'orange', name: 'Orange', hex: '#e07b28' },
  { id: 'yellow', name: 'Yellow', hex: '#d4a514' },
  { id: 'green', name: 'Green', hex: '#3e9a5c' },
  { id: 'teal', name: 'Teal', hex: '#2b9a9a' },
  { id: 'blue', name: 'Blue', hex: '#3d7fd6' },
  { id: 'purple', name: 'Purple', hex: '#8a5cd1' },
  { id: 'pink', name: 'Pink', hex: '#d1508f' },
  { id: 'brown', name: 'Brown', hex: '#9a6b4a' },
]
export const colorHex = (id: string) => COLORS.find((c) => c.id === id)?.hex ?? COLORS[0].hex

export const PRIORITY_LABEL: Record<Priority, string> = { 1: 'Priority 1', 2: 'Priority 2', 3: 'Priority 3', 4: 'Priority 4' }
