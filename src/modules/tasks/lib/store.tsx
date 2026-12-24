import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useToast } from '../../../core/feedback'
import { useReminders } from '../../../core/reminders'
import { useServerCopy } from '../../../core/useServerCopy'
import { USUAL } from './arrange'
import { addDays, daysBetween, describeRecurrence, formatDue, nextDue, todayLocal } from './dates'
import { cheer } from './goals'
import { COLORS } from './model'
import type { Comment, Completion, Deletion, Filter, Label, Project, Section, Settings, Task, TasksData, ViewOptions } from './model'
import { renameInFilter } from './filter'
import { archivedIds, projectTree, withInner, type Placed } from './projects'
import { normalizeName } from './quickAdd'
import { remindNow, type When } from './reminders'

/** The tasks store: a full copy of the open tasks (see useServerCopy) and everything you can do with them. */

type NewTask = Partial<Task> & { content: string }
/** Which window to add or change something is open; without an id it's a new one. "settings" is Goals and reminders. */
export type Editing = { kind: 'project' | 'label' | 'filter' | 'settings'; id?: string }

interface Store {
  status: 'loading' | 'ready' | 'offline'
  data: TasksData
  /** The open tasks, without those of archived projects. Every list starts from these. */
  open: Task[]
  /** The projects that aren't archived, in the order they show. */
  projects: Placed[]
  today: string
  addTask(t: NewTask): Task
  updateTask(id: string, patch: Partial<Task>): void
  /** Change several at once, with one Undo. */
  updateTasks(ids: string[], patch: (t: Task) => Partial<Task>, said: string): void
  /** A copy right below it, with its sub-tasks, all of them open. */
  duplicateTasks(ids: string[]): void
  deleteTasks(ids: string[]): void
  completeTask(id: string): void
  /** Check off for good, also when it repeats. */
  completeForever(id: string): void
  completeTasks(ids: string[]): void
  uncompleteTask(id: string): void
  /** Say that these were just added, with Undo. */
  sayAdded(ids: string[]): void
  addComment(taskId: string, text: string): void
  updateComment(id: string, text: string): void
  deleteComment(id: string): void
  addReminder(taskId: string, when: When): void
  deleteReminder(id: string): void
  saveSettings(patch: Partial<Settings>): void
  /** The tasks picked to change together; null when not picking. */
  selected: ReadonlySet<string> | null
  select(ids: Iterable<string> | null): void
  undoCompletion(c: Completion): void
  /** Bring back something from Recently deleted. */
  restore(d: Deletion): void
  addProject(p: Partial<Project> & { name: string }): Project
  updateProject(id: string, patch: Partial<Project>): void
  /** Put a project away, with the projects inside it, or take it out again. */
  archiveProject(id: string, archived: boolean): void
  /** A copy with its sections and open tasks. */
  duplicateProject(id: string): Project | null
  deleteProject(id: string): void
  addSection(s: Partial<Section> & { name: string; project_id: string | null }): Section
  updateSection(id: string, patch: Partial<Section>): void
  deleteSection(id: string): void
  addLabel(name: string, color?: string): Label
  updateLabel(id: string, patch: Partial<Label>): void
  deleteLabel(id: string): void
  addFilter(f: Pick<Filter, 'name' | 'query' | 'color' | 'favorite'>): Filter
  updateFilter(id: string, patch: Partial<Filter>): void
  deleteFilter(id: string): void
  /** How you like to see a list ("today", "project:…"). */
  viewOf(view: string): ViewOptions
  /** Change that; null goes back to normal. */
  setView(view: string, change: Partial<ViewOptions> | null): void
  editing: Editing | null
  edit(what: Editing | null): void
  /** Label ids for these names, creating any that don't exist yet. */
  labelIds(names: string[]): string[]
  renamePerson(email: string, name: string): void
  /** Open the quick-add dialog with optional defaults. */
  quickAdd: { open: boolean; defaults?: Partial<Task> }
  openQuickAdd(defaults?: Partial<Task>): void
  closeQuickAdd(): void
  /** The task whose window is open. It's in the address (?task=…), so Back closes it and a reload keeps it. */
  openTaskId: string | null
  openTask(id: string | null, o?: { comment?: boolean }): void
}

const EMPTY: TasksData = {
  version: 0,
  me: null,
  projects: [],
  sections: [],
  labels: [],
  filters: [],
  tasks: [],
  completions: [],
  comments: [],
  people: [],
  views: {},
  settings: { daily_goal: 0, weekly_goal: 0, days_off: 0, remind_before: null },
  reminders: [],
  deletions: [],
}

const Ctx = createContext<Store | null>(null)

export const newId = () => crypto.randomUUID()

export const nextPosition = (items: { position: number }[]) => (items.length ? Math.max(...items.map((i) => i.position)) + 1 : 1)

/** The tasks next to this one: in the same section, or under the same task. */
export const siblings = (tasks: Task[], t: Task) => tasks.filter((x) => x.id !== t.id && x.project_id === t.project_id && x.section_id === t.section_id && x.parent_id === t.parent_id)

/** The position right below a task. */
export function below(tasks: Task[], t: Task): number {
  const after = siblings(tasks, t).map((x) => x.position).filter((p) => p > t.position)
  return after.length ? (t.position + Math.min(...after)) / 2 : t.position + 1
}

/** A task and all its sub-tasks. */
export function descendants(tasks: Task[], id: string): Task[] {
  const out: Task[] = []
  const walk = (pid: string) => {
    for (const t of tasks) if (t.parent_id === pid) {
      out.push(t)
      walk(t.id)
    }
  }
  walk(id)
  return out
}

/** The finished tasks this one is in. When it opens again they do too, or it wouldn't be anywhere. */
function finishedAround(tasks: Task[], id: string): Task[] {
  const inside = tasks.find((t) => t.id === id)?.parent_id
  const parent = inside && tasks.find((t) => t.id === inside)
  return parent ? [...(parent.completed_at ? [parent] : []), ...finishedAround(tasks, parent.id)] : []
}

/** Opens finished tasks again. What was finished along with them stays done. */
function reopened(d: TasksData, ids: string[]): TasksData {
  const at = new Map(d.tasks.filter((t) => ids.includes(t.id)).map((t) => [t.id, t.completed_at]))
  return {
    ...d,
    // A repeating task also has the earlier times it was done; those stay.
    completions: d.completions.filter((c) => at.get(c.task_id) !== c.completed_at),
    tasks: d.tasks.map((t) => (at.has(t.id) ? { ...t, completed_at: null } : t)),
  }
}

/** A repeating task on another date: its deadline keeps its distance. */
const moved = (t: Task, date: string): Partial<Task> => ({
  due_date: date,
  deadline: t.deadline && t.due_date ? addDays(t.deadline, daysBetween(t.due_date, date)) : t.deadline,
})

const dueOf = (t: Task) => `${t.due_date} ${t.due_time}`

function useToday() {
  const [today, setToday] = useState(todayLocal())
  useEffect(() => {
    const t = setInterval(() => setToday(todayLocal()), 60000)
    return () => clearInterval(t)
  }, [])
  return today
}

/** The open task lives in the address. Closing goes back past every task opened on the way (task, then sub-task). */
function useOpenTask(): [string | null, Store['openTask']] {
  const { search, state } = useLocation()
  const navigate = useNavigate()
  const id = new URLSearchParams(search).get('task')
  const depth = (state as { taskDepth?: number } | null)?.taskDepth ?? 0
  const open = useCallback<Store['openTask']>(
    (next, o) => {
      if (next === id) return
      if (!next && depth) return navigate(-depth)
      const params = new URLSearchParams(search)
      if (next) params.set('task', next)
      else params.delete('task')
      navigate({ search: params.toString() }, next ? { state: { ...o, taskDepth: depth + 1 } } : { replace: true })
    },
    [depth, id, navigate, search],
  )
  return [id, open]
}

export function TasksProvider({ children }: { children: ReactNode }) {
  const { data, setData, latest: dataRef, status, send } = useServerCopy<TasksData>('/tasks', EMPTY, undefined, ['/house'])
  const toast = useToast()
  const [quickAdd, setQuickAdd] = useState<{ open: boolean; defaults?: Partial<Task> }>({ open: false })
  const [editing, edit] = useState<Editing | null>(null)
  const [selected, setSelected] = useState<ReadonlySet<string> | null>(null)
  const select = useCallback((ids: Iterable<string> | null) => setSelected(ids && new Set(ids)), [])
  const [openTaskId, openTask] = useOpenTask()
  const today = useToday()
  const { open, projects } = useMemo(() => {
    const away = archivedIds(data.projects)
    return {
      open: data.tasks.filter((t) => !t.completed_at && !(t.project_id && away.has(t.project_id))),
      projects: projectTree(data.projects.filter((p) => !away.has(p.id))),
    }
  }, [data.tasks, data.projects])
  const undoable = useCallback((text: string, run: () => void) => toast(text, { action: { label: 'Undo', run } }), [toast])

  const patchTasks = (fn: (ts: Task[]) => Task[]) => setData((d) => ({ ...d, tasks: fn(d.tasks) }))

  const addTask = useCallback(
    (t: NewTask): Task => {
      const d = dataRef.current
      const siblings = d.tasks.filter((x) => x.project_id === (t.project_id ?? null) && x.parent_id === (t.parent_id ?? null) && !x.completed_at)
      const task: Task = {
        id: newId(),
        description: '',
        project_id: null,
        section_id: null,
        parent_id: null,
        position: nextPosition(siblings),
        priority: 4,
        due_date: null,
        due_time: null,
        due_string: null,
        recurrence: null,
        deadline: null,
        labels: [],
        assignee: null,
        completed_at: null,
        created_by: d.me,
        updated_by: d.me,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        ...t,
      }
      patchTasks((ts) => [...ts, task])
      const { completed_at: _c, created_by: _cb, updated_by: _ub, created_at: _ca, updated_at: _ua, ...body } = task
      send('POST', '/items', body)
      return task
    },
    [send],
  )

  const updateTask = useCallback(
    (id: string, patch: Partial<Task>) => {
      const moving = ('project_id' in patch || 'section_id' in patch) && !patch.parent_id
      patchTasks((ts) => {
        const kids = moving ? new Set(descendants(ts, id).map((t) => t.id)) : new Set<string>()
        return ts.map((t) =>
          t.id === id
            ? { ...t, ...patch, updated_at: new Date().toISOString(), updated_by: dataRef.current.me }
            : kids.has(t.id)
              ? {
                  ...t,
                  ...('project_id' in patch ? { project_id: patch.project_id ?? null } : {}),
                  ...('section_id' in patch ? { section_id: patch.section_id ?? null } : {}),
                }
              : t,
        )
      })
      send('PATCH', `/items/${id}`, patch)
    },
    [send],
  )

  const updateTasks = useCallback(
    (ids: string[], patch: (t: Task) => Partial<Task>, said: string) => {
      const before = dataRef.current.tasks.filter((t) => ids.includes(t.id)).map((t) => [t, patch(t)] as const)
      if (!before.length) return
      for (const [t, p] of before) updateTask(t.id, p)
      undoable(said, () => {
        for (const [t, p] of before) updateTask(t.id, Object.fromEntries(Object.keys(p).map((k) => [k, t[k as keyof Task]])))
      })
    },
    [dataRef, undoable, updateTask],
  )

  /** Delete tasks, a section or a project with everything in them, and offer to undo that. */
  const remove = useCallback(
    (kind: Deletion['kind'], ...ids: string[]) => {
      const d = dataRef.current
      const id = ids[0]
      const inside = kind === 'task' ? new Set(ids.flatMap((i) => [i, ...descendants(d.tasks, i).map((t) => t.id)])) : null
      const goes = (t: Task) => (inside ? inside.has(t.id) : kind === 'section' ? t.section_id === id : t.project_id === id)
      const tasks = d.tasks.filter(goes)
      const sections = d.sections.filter((s) => (kind === 'section' ? s.id === id : kind === 'project' && s.project_id === id))
      const projects = kind === 'project' ? d.projects.filter((p) => p.id === id) : []
      const many = `${ids.length} tasks`
      const name = ids.length > 1 ? many : kind === 'task' ? d.tasks.find((t) => t.id === id)?.content : kind === 'section' ? sections[0]?.name : projects[0]?.name
      if (!name) return
      const deletion: Deletion = { id: newId(), kind, name, deleted_by: d.me, deleted_at: new Date().toISOString() }
      const [t, s, p] = [new Set(tasks), new Set(sections), new Set(projects)]
      setData((x) => ({
        ...x,
        tasks: x.tasks.filter((y) => !goes(y) && !t.has(y)),
        sections: x.sections.filter((y) => !s.has(y)),
        projects: x.projects.filter((y) => !p.has(y)),
        deletions: [deletion, ...x.deletions],
      }))
      for (const i of ids) send('POST', `/${kind === 'task' ? 'items' : `${kind}s`}/${i}/delete`, { deletion_id: deletion.id, ...(ids.length > 1 ? { name } : {}) })
      undoable(kind === 'task' ? (ids.length > 1 ? `${many} deleted` : '1 task deleted') : `“${name}” deleted`, () => {
        setData((x) => ({
          ...x,
          tasks: [...x.tasks, ...tasks],
          sections: [...x.sections, ...sections],
          projects: [...x.projects, ...projects],
          deletions: x.deletions.filter((y) => y.id !== deletion.id),
        }))
        send('POST', `/deletions/${deletion.id}/undo`)
      })
    },
    [dataRef, send, setData, undoable],
  )
  const deleteTasks = useCallback((ids: string[]) => ids.length && remove('task', ...ids), [remove])

  /** Copies a task with its sub-tasks, all of them open. */
  const copyTask = useCallback(
    (t: Task, more: Partial<Task>): Task => {
      const { id: _id, completed_at: _c, created_at: _a, created_by: _b, updated_at: _u, updated_by: _ub, ...rest } = t
      const made = addTask({ ...rest, ...more })
      for (const kid of dataRef.current.tasks.filter((k) => k.parent_id === t.id)) copyTask(kid, { ...more, position: kid.position, parent_id: made.id })
      return made
    },
    [addTask, dataRef],
  )
  const duplicateTasks = useCallback(
    (ids: string[]) => {
      const { tasks } = dataRef.current
      const made = ids.flatMap((id) => {
        const t = tasks.find((x) => x.id === id)
        if (!t) return []
        return copyTask(t, { position: below(tasks, t) }).id
      })
      if (made.length) undoable(made.length === 1 ? 'Task duplicated' : `${made.length} tasks duplicated`, () => remove('task', ...made))
    },
    [copyTask, dataRef, remove, undoable],
  )
  const sayAdded = useCallback((ids: string[]) => undoable(ids.length === 1 ? '1 task added' : `${ids.length} tasks added`, () => remove('task', ...ids)), [remove, undoable])
  const restore = useCallback(
    (d: Deletion) => {
      setData((x) => ({ ...x, deletions: x.deletions.filter((y) => y.id !== d.id) }))
      send('POST', `/deletions/${d.id}/undo`, undefined, { reload: true })
      toast(`“${d.name}” is back`)
    },
    [send, setData, toast],
  )

  const undoCompletion = useCallback(
    (c: Completion) => {
      setData((d) => {
        const tasks = d.tasks.map((t) => {
          if (t.id === c.task_id) return { ...t, completed_at: null, ...(c.prev_due_date ? { ...moved(t, c.prev_due_date), due_time: c.prev_due_time } : {}) }
          if (c.closed_ids.includes(t.id)) return { ...t, completed_at: null }
          const was = c.reopened.find(([id]) => id === t.id)
          return was ? { ...t, completed_at: was[1] } : t
        })
        const around = finishedAround(tasks, c.task_id).map((t) => t.id)
        return reopened({ ...d, tasks, completions: d.completions.filter((x) => x.id !== c.id) }, around)
      })
      send('POST', `/completions/${c.id}/undo`)
    },
    [send],
  )

  /** Check off one task. Gives back what undoes it, and what to say. */
  const finish = useCallback(
    (id: string, forever = false): [Completion, string] | null => {
      const d = dataRef.current
      const task = d.tasks.find((t) => t.id === id)
      if (!task || task.completed_at) return null
      const at = new Date().toISOString()
      // A repeating task moves on, unless this was its last time.
      const date = !forever && task.recurrence ? nextDue(task.recurrence, task.due_date, todayLocal()) : null
      const inside = descendants(d.tasks, id)
      const reopened = date ? inside.filter((t) => t.completed_at) : []
      const closed = date ? [] : inside.filter((t) => !t.completed_at)
      const completion: Completion = {
        id: newId(),
        task_id: id,
        content: task.content,
        project_id: task.project_id,
        completed_at: at,
        completed_by: d.me,
        prev_due_date: date ? task.due_date : null,
        prev_due_time: date ? task.due_time : null,
        closed_ids: closed.map((t) => t.id),
        reopened: reopened.map((t) => [t.id, t.completed_at!]),
      }
      const close = new Set(date ? [] : [id, ...completion.closed_ids])
      const open = new Set(reopened.map((t) => t.id))
      setData((s) => ({
        ...s,
        completions: [completion, ...s.completions],
        tasks: s.tasks.map((t) => (date && t.id === id ? { ...t, ...moved(t, date) } : open.has(t.id) ? { ...t, completed_at: null } : close.has(t.id) ? { ...t, completed_at: at } : t)),
      }))
      send('POST', `/items/${id}/complete`, { completion_id: completion.id, ...(date ? { next_due: { date, time: task.due_time } } : {}) })
      if (!date) return [completion, '1 task completed']
      const often = task.due_string || describeRecurrence(task.recurrence!)
      return [completion, `Done. Next: ${formatDue(date, task.due_time, todayLocal()).label} (${often})`]
    },
    [dataRef, send, setData],
  )
  const completeTasks = useCallback(
    (ids: string[], forever = false) => {
      const { tasks } = dataRef.current
      // A sub-task is checked off along with the task it's in.
      const inside = new Set(ids.flatMap((id) => descendants(tasks, id).map((t) => t.id)))
      const { completions, me, settings } = dataRef.current
      const done = ids.filter((id) => !inside.has(id)).flatMap((id) => [finish(id, forever)].filter((x) => !!x))
      if (!done.length) return
      const mine = completions.filter((c) => c.completed_by === me).map((c) => c.completed_at)
      const said = done.length === 1 ? done[0][1] : `${done.length} tasks completed`
      undoable([said, cheer(mine, done.length, settings, todayLocal())].filter(Boolean).join(' · '), () => done.forEach(([c]) => undoCompletion(c)))
    },
    [dataRef, finish, undoable, undoCompletion],
  )
  const completeTask = useCallback((id: string) => completeTasks([id]), [completeTasks])
  const completeForever = useCallback((id: string) => completeTasks([id], true), [completeTasks])

  const uncompleteTask = useCallback(
    (id: string) => {
      const { tasks, completions } = dataRef.current
      const at = tasks.find((t) => t.id === id)?.completed_at
      const c = completions.find((x) => x.task_id === id && x.completed_at === at)
      if (c) return undoCompletion(c)
      // It was finished along with the task it's in.
      setData((d) => reopened(d, [id, ...finishedAround(d.tasks, id).map((t) => t.id)]))
      send('POST', `/items/${id}/reopen`)
    },
    [dataRef, send, setData, undoCompletion],
  )

  // ---- comments ----
  const addComment = useCallback(
    (task_id: string, text: string) => {
      const c: Comment = { id: newId(), task_id, text, created_by: dataRef.current.me, created_at: new Date().toISOString(), edited_at: null }
      setData((d) => ({ ...d, comments: [...d.comments, c] }))
      send('POST', '/comments', { id: c.id, task_id, text })
    },
    [dataRef, send, setData],
  )
  const updateComment = useCallback(
    (id: string, text: string) => {
      setData((d) => ({ ...d, comments: d.comments.map((c) => (c.id === id ? { ...c, text, edited_at: new Date().toISOString() } : c)) }))
      send('PATCH', `/comments/${id}`, { text })
    },
    [send, setData],
  )
  const deleteComment = useCallback(
    (id: string) => {
      const c = dataRef.current.comments.find((x) => x.id === id)
      if (!c) return
      setData((d) => ({ ...d, comments: d.comments.filter((x) => x.id !== id) }))
      send('DELETE', `/comments/${id}`)
      undoable('Comment deleted', () => {
        setData((d) => ({ ...d, comments: [...d.comments, c].sort((a, b) => a.created_at.localeCompare(b.created_at)) }))
        send('POST', `/comments/${id}/restore`)
      })
    },
    [dataRef, send, setData, undoable],
  )

  // ---- reminders and goals ----
  const addReminder = useCallback(
    (task_id: string, when: When) => {
      const r = { id: newId(), task_id, ...when }
      setData((d) => ({ ...d, reminders: [...d.reminders, r] }))
      send('POST', '/reminders', r)
    },
    [send, setData],
  )
  const deleteReminder = useCallback(
    (id: string) => {
      const r = dataRef.current.reminders.find((x) => x.id === id)
      if (!r) return
      setData((d) => ({ ...d, reminders: d.reminders.filter((x) => x.id !== id) }))
      send('DELETE', `/reminders/${id}`)
      undoable('Reminder deleted', () => {
        setData((d) => ({ ...d, reminders: [...d.reminders, r] }))
        send('POST', `/reminders/${id}/restore`)
      })
    },
    [dataRef, send, setData, undoable],
  )
  const saveSettings = useCallback(
    (patch: Partial<Settings>) => {
      setData((d) => ({ ...d, settings: { ...d.settings, ...patch } }))
      send('POST', '/settings', patch)
    },
    [send, setData],
  )

  // ---- projects, sections, labels ----
  const addProject = useCallback(
    (p: Partial<Project> & { name: string }): Project => {
      const proj: Project = { id: newId(), color: COLORS[1 + (dataRef.current.projects.length % (COLORS.length - 1))].id, position: nextPosition(dataRef.current.projects), parent_id: null, favorite: false, archived: false, ...p }
      setData((d) => ({ ...d, projects: [...d.projects, proj] }))
      send('POST', '/projects', proj)
      return proj
    },
    [send],
  )
  const updateFilter = useCallback(
    (id: string, patch: Partial<Filter>) => {
      setData((d) => ({ ...d, filters: d.filters.map((f) => (f.id === id ? { ...f, ...patch } : f)) }))
      send('PATCH', `/filters/${id}`, patch)
    },
    [send, setData],
  )
  /** Saved filters name projects, sections and labels, so they follow a new name. */
  const renamed = useCallback(
    (sign: '#' | '/' | '@', from: string | undefined, to: string | undefined) => {
      if (!from || !to || from === to) return
      for (const f of dataRef.current.filters) {
        const query = renameInFilter(f.query, sign, from, to)
        if (query !== f.query) updateFilter(f.id, { query })
      }
    },
    [dataRef, updateFilter],
  )
  const updateProject = useCallback(
    (id: string, patch: Partial<Project>) => {
      renamed('#', dataRef.current.projects.find((p) => p.id === id)?.name, patch.name)
      setData((d) => ({ ...d, projects: d.projects.map((p) => (p.id === id ? { ...p, ...patch } : p)) }))
      send('PATCH', `/projects/${id}`, patch)
    },
    [dataRef, renamed, send, setData],
  )
  const archiveProject = useCallback(
    (id: string, archived: boolean) => {
      const { projects: all } = dataRef.current
      const p = all.find((x) => x.id === id)
      if (!p) return
      updateProject(id, { archived })
      // Taking it out of an archived project it's in takes it out of the archive too.
      const outer = all.find((x) => x.id !== id && x.archived && withInner(all, x.id).has(id))
      if (!archived && outer) updateProject(id, { parent_id: null })
      undoable(archived ? `“${p.name}” archived` : `“${p.name}” is back`, () => updateProject(id, { archived: p.archived, parent_id: p.parent_id }))
    },
    [dataRef, undoable, updateProject],
  )
  const deleteProject = useCallback((id: string) => remove('project', id), [remove])
  const addSection = useCallback(
    (s: Partial<Section> & { name: string; project_id: string | null }): Section => {
      const siblings = dataRef.current.sections.filter((x) => x.project_id === s.project_id)
      const sec: Section = { id: newId(), position: nextPosition(siblings), ...s }
      setData((d) => ({ ...d, sections: [...d.sections, sec] }))
      send('POST', '/sections', sec)
      return sec
    },
    [send],
  )
  const updateSection = useCallback(
    (id: string, patch: Partial<Section>) => {
      renamed('/', dataRef.current.sections.find((x) => x.id === id)?.name, patch.name)
      setData((d) => ({ ...d, sections: d.sections.map((s) => (s.id === id ? { ...s, ...patch } : s)) }))
      send('PATCH', `/sections/${id}`, patch)
    },
    [dataRef, renamed, send, setData],
  )
  const deleteSection = useCallback((id: string) => remove('section', id), [remove])
  const duplicateProject = useCallback(
    (id: string): Project | null => {
      const d = dataRef.current
      const p = d.projects.find((x) => x.id === id)
      if (!p) return null
      const after = d.projects.filter((x) => x.parent_id === p.parent_id && x.position > p.position)
      const made = addProject({ name: `Copy of ${p.name}`, color: p.color, parent_id: p.parent_id, position: after.length ? (p.position + Math.min(...after.map((x) => x.position))) / 2 : p.position + 1 })
      const sections = new Map(d.sections.filter((x) => x.project_id === id).map((x) => [x.id, addSection({ name: x.name, position: x.position, project_id: made.id }).id]))
      for (const t of d.tasks.filter((x) => x.project_id === id && !x.parent_id && !x.completed_at))
        copyTask(t, { project_id: made.id, section_id: (t.section_id && sections.get(t.section_id)) || null })
      undoable(`“${p.name}” duplicated`, () => remove('project', made.id))
      return made
    },
    [addProject, addSection, copyTask, dataRef, remove, undoable],
  )
  const addLabel = useCallback(
    (name: string, color = 'gray'): Label => {
      const label: Label = { id: newId(), name: name.trim(), color, position: nextPosition(dataRef.current.labels), favorite: false }
      dataRef.current = { ...dataRef.current, labels: [...dataRef.current.labels, label] }
      setData((d) => ({ ...d, labels: [...d.labels, label] }))
      send('POST', '/labels', label)
      return label
    },
    [send],
  )
  const updateLabel = useCallback(
    (id: string, patch: Partial<Label>) => {
      renamed('@', dataRef.current.labels.find((l) => l.id === id)?.name, patch.name)
      setData((d) => ({ ...d, labels: d.labels.map((l) => (l.id === id ? { ...l, ...patch } : l)) }))
      send('PATCH', `/labels/${id}`, patch)
    },
    [dataRef, renamed, send, setData],
  )
  const deleteLabel = useCallback(
    (id: string) => {
      setData((d) => ({
        ...d,
        labels: d.labels.filter((l) => l.id !== id),
        tasks: d.tasks.map((t) => (t.labels.includes(id) ? { ...t, labels: t.labels.filter((x) => x !== id) } : t)),
      }))
      send('DELETE', `/labels/${id}`)
    },
    [send],
  )
  const addFilter = useCallback(
    (f: Pick<Filter, 'name' | 'query' | 'color' | 'favorite'>): Filter => {
      const filter: Filter = { id: newId(), position: nextPosition(dataRef.current.filters), ...f }
      setData((d) => ({ ...d, filters: [...d.filters, filter] }))
      send('POST', '/filters', filter)
      return filter
    },
    [dataRef, send, setData],
  )
  const deleteFilter = useCallback(
    (id: string) => {
      const f = dataRef.current.filters.find((x) => x.id === id)
      if (!f) return
      setData((d) => ({ ...d, filters: d.filters.filter((x) => x.id !== id) }))
      send('DELETE', `/filters/${id}`)
      undoable(`“${f.name}” deleted`, () => {
        setData((d) => ({ ...d, filters: [...d.filters, f] }))
        send('POST', '/filters', f)
      })
    },
    [dataRef, send, setData, undoable],
  )
  const viewOf = useCallback((view: string): ViewOptions => ({ ...USUAL, ...data.views[view] }), [data.views])
  const setView = useCallback(
    (view: string, change: Partial<ViewOptions> | null) => {
      const now = { ...USUAL, ...dataRef.current.views[view], ...change }
      // Only what isn't usual is kept.
      const options = change && Object.fromEntries(Object.entries(now).filter(([k, v]) => v !== USUAL[k as keyof ViewOptions]))
      setData((d) => ({ ...d, views: { ...d.views, [view]: options ?? {} } }))
      send('POST', '/views', { view, options: options && Object.keys(options).length ? options : null })
    },
    [dataRef, send, setData],
  )
  const labelIds = useCallback(
    (names: string[]) =>
      names.map((n) => {
        const found = dataRef.current.labels.find((l) => normalizeName(l.name) === normalizeName(n))
        return (found ?? addLabel(n)).id
      }),
    [addLabel],
  )
  const renamePerson = useCallback(
    (email: string, name: string) => {
      setData((d) => ({ ...d, people: d.people.map((p) => (p.email === email ? { ...p, name } : p)) }))
      send('PATCH', `/people/${encodeURIComponent(email)}`, { name })
    },
    [send],
  )

  // Reminders open the task where you are at that moment, not where you were when they came up.
  const opener = useRef(openTask)
  opener.current = openTask
  const navigate = useNavigate()
  /** Which tasks a reminder came up for, with the date they had. */
  const reminded = useRef(new Map<string, string>())
  const answered = useReminders(
    status === 'ready',
    (now) => {
      const { reminders, settings, me } = dataRef.current
      return remindNow(open, reminders, settings, me, now).map(({ task, at, until }) => {
        reminded.current.set(task.id, dueOf(task))
        const when = task.due_date ? formatDue(task.due_date, task.due_time, todayLocal(now)).label : ''
        return { id: task.id, date: until.slice(0, 10), at, text: ['🔔 ' + task.content, when].filter(Boolean).join(' · '), action: 'Open', run: () => opener.current(task.id) }
      })
    },
    (all) => {
      const names = open.filter((t) => all.some((r) => r.id === t.id)).map((t) => t.content)
      return { id: 'tasks', date: today, text: `🔔 ${names.length} tasks: ${names.slice(0, 2).join(', ')} and ${names.length - 2} more`, action: 'Show', run: () => navigate('/tasks/today') }
    },
  )
  // Done, deleted or moved, by either of you: no need to be reminded any more.
  useEffect(() => {
    for (const [id, due] of reminded.current) {
      const t = open.find((x) => x.id === id)
      if (t && dueOf(t) === due) continue
      reminded.current.delete(id)
      answered(id)
    }
  }, [answered, open])

  const value = useMemo<Store>(
    () => ({
      status,
      data,
      open,
      projects,
      today,
      addTask,
      updateTask,
      updateTasks,
      duplicateTasks,
      deleteTasks,
      completeTask,
      completeForever,
      completeTasks,
      uncompleteTask,
      sayAdded,
      addComment,
      updateComment,
      deleteComment,
      addReminder,
      deleteReminder,
      saveSettings,
      selected,
      select,
      undoCompletion,
      restore,
      addProject,
      updateProject,
      archiveProject,
      duplicateProject,
      deleteProject,
      addSection,
      updateSection,
      deleteSection,
      addLabel,
      updateLabel,
      deleteLabel,
      addFilter,
      updateFilter,
      deleteFilter,
      viewOf,
      setView,
      editing,
      edit,
      labelIds,
      renamePerson,
      quickAdd,
      openQuickAdd: (defaults) => setQuickAdd({ open: true, defaults }),
      closeQuickAdd: () => setQuickAdd({ open: false }),
      openTaskId,
      openTask,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [status, data, open, projects, today, quickAdd, openTaskId, openTask, selected, editing],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useTasks(): Store {
  const s = useContext(Ctx)
  if (!s) throw new Error('useTasks outside TasksProvider')
  return s
}
