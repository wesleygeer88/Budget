import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useToast } from '../../../core/feedback'
import { useServerCopy } from '../../../core/useServerCopy'
import { describeRecurrence, formatDue, nextDue, todayLocal } from './dates'
import { COLORS } from './model'
import type { Completion, Label, Project, Section, Task, TasksData } from './model'
import { normalizeName } from './quickAdd'

/** The tasks store: a full copy of the open tasks (see useServerCopy) and everything you can do with them. */

type NewTask = Partial<Task> & { content: string }

interface Store {
  status: 'loading' | 'ready' | 'offline'
  data: TasksData
  today: string
  addTask(t: NewTask): Task
  updateTask(id: string, patch: Partial<Task>): void
  deleteTask(id: string): void
  completeTask(id: string): void
  uncompleteTask(id: string): void
  undoCompletion(c: Completion): void
  addProject(p: Partial<Project> & { name: string }): Project
  updateProject(id: string, patch: Partial<Project>): void
  deleteProject(id: string): void
  addSection(s: Partial<Section> & { name: string; project_id: string | null }): Section
  updateSection(id: string, patch: Partial<Section>): void
  deleteSection(id: string): void
  addLabel(name: string, color?: string): Label
  updateLabel(id: string, patch: Partial<Label>): void
  deleteLabel(id: string): void
  /** Label ids for these names, creating any that don't exist yet. */
  labelIds(names: string[]): string[]
  renamePerson(email: string, name: string): void
  /** Open the quick-add dialog with optional defaults. */
  quickAdd: { open: boolean; defaults?: Partial<Task> }
  openQuickAdd(defaults?: Partial<Task>): void
  closeQuickAdd(): void
  /** Task shown in the detail dialog. */
  openTaskId: string | null
  openTask(id: string | null): void
}

const EMPTY: TasksData = { version: 0, me: null, projects: [], sections: [], labels: [], tasks: [], completions: [], people: [] }

const Ctx = createContext<Store | null>(null)

export const newId = () => crypto.randomUUID()

export const nextPosition = (items: { position: number }[]) => (items.length ? Math.max(...items.map((i) => i.position)) + 1 : 1)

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

function useToday() {
  const [today, setToday] = useState(todayLocal())
  useEffect(() => {
    const t = setInterval(() => setToday(todayLocal()), 60000)
    return () => clearInterval(t)
  }, [])
  return today
}

export function TasksProvider({ children }: { children: ReactNode }) {
  const { data, setData, latest: dataRef, status, send } = useServerCopy<TasksData>('/tasks', EMPTY)
  const toast = useToast()
  const [quickAdd, setQuickAdd] = useState<{ open: boolean; defaults?: Partial<Task> }>({ open: false })
  const [openTaskId, setOpenTaskId] = useState<string | null>(null)
  const today = useToday()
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
            ? { ...t, ...patch, updated_at: new Date().toISOString() }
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

  const deleteTask = useCallback(
    (id: string) => {
      patchTasks((ts) => {
        const gone = new Set([id, ...descendants(ts, id).map((t) => t.id)])
        return ts.filter((t) => !gone.has(t.id))
      })
      setOpenTaskId((o) => (o === id ? null : o))
      send('DELETE', `/items/${id}`)
    },
    [send],
  )

  const undoCompletion = useCallback(
    (c: Completion) => {
      setData((d) => ({
        ...d,
        completions: d.completions.filter((x) => x.id !== c.id),
        tasks: d.tasks.map((t) =>
          t.id === c.task_id
            ? { ...t, completed_at: null, ...(c.prev_due_date ? { due_date: c.prev_due_date, due_time: c.prev_due_time } : {}) }
            : c.closed_ids.includes(t.id)
              ? { ...t, completed_at: null }
              : t,
        ),
      }))
      send('POST', `/completions/${c.id}/undo`)
    },
    [send],
  )

  const completeTask = useCallback(
    (id: string) => {
      const d = dataRef.current
      const task = d.tasks.find((t) => t.id === id)
      if (!task || task.completed_at) return
      const at = new Date().toISOString()
      const cid = newId()
      let completion: Completion
      if (task.recurrence) {
        const date = nextDue(task.recurrence, task.due_date, todayLocal())
        completion = {
          id: cid,
          task_id: id,
          content: task.content,
          project_id: task.project_id,
          completed_at: at,
          completed_by: d.me,
          prev_due_date: task.due_date,
          prev_due_time: task.due_time,
          closed_ids: [],
        }
        setData((s) => ({
          ...s,
          completions: [completion, ...s.completions],
          tasks: s.tasks.map((t) => (t.id === id ? { ...t, due_date: date } : t)),
        }))
        send('POST', `/items/${id}/complete`, { completion_id: cid, next_due: { date, time: task.due_time } })
        const r = task.due_string || describeRecurrence(task.recurrence)
        undoable(`Done. Next: ${formatDue(date, task.due_time, todayLocal()).label} (${r})`, () => undoCompletion(completion))
      } else {
        const kids = descendants(d.tasks, id).filter((t) => !t.completed_at)
        completion = {
          id: cid,
          task_id: id,
          content: task.content,
          project_id: task.project_id,
          completed_at: at,
          completed_by: d.me,
          prev_due_date: null,
          prev_due_time: null,
          closed_ids: kids.map((k) => k.id),
        }
        const closed = new Set([id, ...completion.closed_ids])
        setData((s) => ({
          ...s,
          completions: [completion, ...s.completions],
          tasks: s.tasks.map((t) => (closed.has(t.id) ? { ...t, completed_at: at } : t)),
        }))
        send('POST', `/items/${id}/complete`, { completion_id: cid })
        undoable('1 task completed', () => undoCompletion(completion))
      }
    },
    [send, undoable, undoCompletion],
  )

  const uncompleteTask = useCallback(
    (id: string) => {
      const c = dataRef.current.completions.find((x) => x.task_id === id)
      if (c) undoCompletion(c)
    },
    [undoCompletion],
  )

  // ---- projects, sections, labels ----
  const addProject = useCallback(
    (p: Partial<Project> & { name: string }): Project => {
      const proj: Project = { id: newId(), color: COLORS[1 + (dataRef.current.projects.length % (COLORS.length - 1))].id, position: nextPosition(dataRef.current.projects), favorite: false, archived: false, ...p }
      setData((d) => ({ ...d, projects: [...d.projects, proj] }))
      send('POST', '/projects', proj)
      return proj
    },
    [send],
  )
  const updateProject = useCallback(
    (id: string, patch: Partial<Project>) => {
      setData((d) => ({ ...d, projects: d.projects.map((p) => (p.id === id ? { ...p, ...patch } : p)) }))
      send('PATCH', `/projects/${id}`, patch)
    },
    [send],
  )
  const deleteProject = useCallback(
    (id: string) => {
      setData((d) => ({
        ...d,
        projects: d.projects.filter((p) => p.id !== id),
        sections: d.sections.filter((s) => s.project_id !== id),
        tasks: d.tasks.filter((t) => t.project_id !== id),
      }))
      send('DELETE', `/projects/${id}`)
    },
    [send],
  )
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
      setData((d) => ({ ...d, sections: d.sections.map((s) => (s.id === id ? { ...s, ...patch } : s)) }))
      send('PATCH', `/sections/${id}`, patch)
    },
    [send],
  )
  const deleteSection = useCallback(
    (id: string) => {
      setData((d) => ({ ...d, sections: d.sections.filter((s) => s.id !== id), tasks: d.tasks.filter((t) => t.section_id !== id) }))
      send('DELETE', `/sections/${id}`)
    },
    [send],
  )
  const addLabel = useCallback(
    (name: string, color = 'gray'): Label => {
      const label: Label = { id: newId(), name: name.trim(), color, position: nextPosition(dataRef.current.labels) }
      dataRef.current = { ...dataRef.current, labels: [...dataRef.current.labels, label] }
      setData((d) => ({ ...d, labels: [...d.labels, label] }))
      send('POST', '/labels', label)
      return label
    },
    [send],
  )
  const updateLabel = useCallback(
    (id: string, patch: Partial<Label>) => {
      setData((d) => ({ ...d, labels: d.labels.map((l) => (l.id === id ? { ...l, ...patch } : l)) }))
      send('PATCH', `/labels/${id}`, patch)
    },
    [send],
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

  const value = useMemo<Store>(
    () => ({
      status,
      data,
      today,
      addTask,
      updateTask,
      deleteTask,
      completeTask,
      uncompleteTask,
      undoCompletion,
      addProject,
      updateProject,
      deleteProject,
      addSection,
      updateSection,
      deleteSection,
      addLabel,
      updateLabel,
      deleteLabel,
      labelIds,
      renamePerson,
      quickAdd,
      openQuickAdd: (defaults) => setQuickAdd({ open: true, defaults }),
      closeQuickAdd: () => setQuickAdd({ open: false }),
      openTaskId,
      openTask: setOpenTaskId,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [status, data, today, quickAdd, openTaskId],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useTasks(): Store {
  const s = useContext(Ctx)
  if (!s) throw new Error('useTasks outside TasksProvider')
  return s
}

// ---- selectors ----

export const isOpen = (t: Task) => !t.completed_at

export function bySort(a: Task, b: Task) {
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
