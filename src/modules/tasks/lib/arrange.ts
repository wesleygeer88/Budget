import { dayHeading, formatDate } from './dates'
import type { GroupBy, Priority, SortBy, Task, TasksData, ViewOptions } from './model'
import type { Placed } from './projects'

/** Putting the tasks of a page in order and in groups. */

export function bySort(a: { position: number }, b: { position: number }) {
  return a.position - b.position
}

/** Order for date views: earliest first, timed before untimed, then priority. */
export function byDue(a: Task, b: Task) {
  return (
    (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999') ||
    (a.due_time ?? '99').localeCompare(b.due_time ?? '99') ||
    a.priority - b.priority ||
    a.position - b.position
  )
}

/** Belongs on Today: planned for today or earlier, or it has to be done by now. */
export const isNow = (t: Task, today: string) => (!!t.due_date && t.due_date <= today) || (!!t.deadline && t.deadline <= today)

export const USUAL: ViewOptions = { layout: 'list', group: 'none', sort: 'usual', desc: false, done: false }

export const GROUPS: Record<GroupBy, string> = { none: 'Nothing', date: 'Date', deadline: 'Deadline', priority: 'Priority', label: 'Label', person: 'Person', project: 'Project' }
export const SORTS: Record<SortBy, string> = { usual: '', name: 'Name', date: 'Date', deadline: 'Deadline', priority: 'Priority', person: 'Person', added: 'Date added' }

/** How two tasks compare, or null to leave them in their usual order. What isn't set always comes last. */
export function comparer({ sort, desc }: Pick<ViewOptions, 'sort' | 'desc'>, data: TasksData): ((a: Task, b: Task) => number) | null {
  if (sort === 'usual') return null
  const key: (t: Task) => string | null = {
    name: (t: Task) => t.content,
    date: (t: Task) => t.due_date && `${t.due_date} ${t.due_time ?? '99'}`,
    deadline: (t: Task) => t.deadline,
    priority: (t: Task) => String(t.priority),
    person: (t: Task) => data.people.find((p) => p.email === t.assignee)?.name ?? null,
    added: (t: Task) => t.created_at,
  }[sort]
  return (a, b) => {
    const [x, y] = [key(a), key(b)]
    if (x === null || y === null) return x === y ? byDue(a, b) : x === null ? 1 : -1
    return (desc ? -1 : 1) * x.localeCompare(y, undefined, { numeric: true, sensitivity: 'base' }) || byDue(a, b)
  }
}

export interface Group {
  key: string
  /** Empty for tasks that come before the first title. */
  title: string
  tasks: Task[]
  /** What a task that's added here gets; without it there's no Add task. */
  add?: Partial<Task>
  /** What changes on a task that's dropped here; without it nothing can be. */
  drop?: (t: Task) => Partial<Task>
}

/** The same tasks in groups by one of their details. `all` also gives the empty ones, to drop tasks on (on a board). */
export function groupTasks(tasks: Task[], by: GroupBy, { data, projects, today, all }: { data: TasksData; projects: Placed[]; today: string; all?: boolean }): Group[] {
  const make = (key: string, title: string, fits: (t: Task) => boolean, set: Partial<Task> | null, drop?: Group['drop']): Group => ({
    key: `${by}:${key}`,
    title,
    tasks: tasks.filter(fits),
    ...(set ? { add: set, drop: drop ?? (() => set) } : {}),
  })
  const days = (of: 'due_date' | 'deadline') => {
    const dates = [...new Set(tasks.map((t) => t[of]).filter((d): d is string => !!d && d >= today))].sort()
    return [
      make('late', of === 'deadline' ? 'Deadline passed' : 'Overdue', (t) => !!t[of] && t[of] < today, null),
      ...dates.map((d) => make(d, of === 'deadline' ? formatDate(d, today) : dayHeading(d, today), (t) => t[of] === d, { [of]: d })),
      make('none', of === 'deadline' ? 'No deadline' : 'No date', (t) => !t[of], { [of]: null }, () => (of === 'deadline' ? { deadline: null } : { due_date: null, due_time: null, due_string: null, recurrence: null })),
    ]
  }
  const groups: Record<GroupBy, () => Group[]> = {
    none: () => [make('all', '', () => true, null)],
    date: () => days('due_date'),
    deadline: () => days('deadline'),
    priority: () => ([1, 2, 3, 4] as Priority[]).map((p) => make(String(p), p === 4 ? 'No priority' : `Priority ${p}`, (t) => t.priority === p, { priority: p })),
    label: () => [
      ...[...data.labels].sort(bySort).map((l) => make(l.id, `@${l.name}`, (t) => t.labels.includes(l.id), { labels: [l.id] }, (t) => ({ labels: [...new Set([...t.labels, l.id])] }))),
      make('none', 'No label', (t) => !t.labels.length, { labels: [] }),
    ],
    person: () => [...data.people.map((p) => make(p.email, p.name, (t) => t.assignee === p.email, { assignee: p.email })), make('none', 'Nobody', (t) => !t.assignee, { assignee: null })],
    project: () => [
      make('inbox', 'Inbox', (t) => !t.project_id, { project_id: null, section_id: null }),
      ...projects.map(({ project: p }) => make(p.id, p.name, (t) => t.project_id === p.id, { project_id: p.id, section_id: null })),
    ],
  }
  // On a board you can drop a task on any priority or person, but not on every label and project there is.
  const keepEmpty = all && (by === 'priority' || by === 'person')
  return groups[by]().filter((g) => g.tasks.length || (keepEmpty && g.drop))
}
