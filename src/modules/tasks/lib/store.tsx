import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { describeRecurrence, formatDue, nextDue, todayLocal } from './dates'
import { COLORS } from './model'
import type { Completion, Label, Project, Section, Task, TasksData } from './model'
import { normalizeName } from './quickAdd'

/**
 * The tasks store keeps a full copy of the open tasks in memory. Every change is applied
 * here right away and sent to the server in order; other people's changes arrive by polling
 * a version number.
 */

export type Status = 'loading' | 'ready' | 'offline' | 'error'

export interface Toast {
  id: number
  text: string
  undo?: () => void
}

type NewTask = Partial<Task> & { content: string }

interface Store {
  status: Status
  data: TasksData
  today: string
  toasts: Toast[]
  dismissToast(id: number): void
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

async function call(method: string, path: string, body?: unknown): Promise<{ version?: number }> {
  const r = await fetch(`/api/tasks${path}`, {
    method,
    headers: body === undefined ? { accept: 'application/json' } : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!r.ok) throw new Error(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? `Error ${r.status}`)
  return r.json()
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
  const [data, setData] = useState<TasksData>(EMPTY)
  const [status, setStatus] = useState<Status>('loading')
  const [toasts, setToasts] = useState<Toast[]>([])
  const [quickAdd, setQuickAdd] = useState<{ open: boolean; defaults?: Partial<Task> }>({ open: false })
  const [openTaskId, setOpenTaskId] = useState<string | null>(null)
  const today = useToday()

  const version = useRef(0)
  const queue = useRef<Promise<void>>(Promise.resolve())
  const pending = useRef(0)
  const stale = useRef(false)
  const dataRef = useRef(data)
  dataRef.current = data
  const toastSeq = useRef(0)

  const toast = useCallback((text: string, undo?: () => void) => {
    const id = ++toastSeq.current
    setToasts((ts) => [...ts.slice(-2), { id, text, undo }])
    setTimeout(() => setToasts((ts) => ts.filter((t) => t.id !== id)), undo ? 7000 : 4000)
  }, [])
  const dismissToast = useCallback((id: number) => setToasts((ts) => ts.filter((t) => t.id !== id)), [])

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/tasks', { headers: { accept: 'application/json' } })
      if (!r.ok || !(r.headers.get('content-type') ?? '').includes('json')) {
        setStatus((s) => (s === 'loading' ? 'offline' : 'error'))
        return
      }
      const j = (await r.json()) as TasksData
      if (pending.current) {
        stale.current = true
        return
      }
      version.current = j.version
      stale.current = false
      setData(j)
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
        const r = await fetch('/api/tasks/version', { headers: { accept: 'application/json' } })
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
    (method: string, path: string, body?: unknown) => {
      pending.current++
      queue.current = queue.current.then(async () => {
        try {
          const r = await call(method, path, body)
          if (typeof r.version === 'number') {
            if (r.version === version.current + 1) version.current = r.version
            else stale.current = true
          }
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
        toast(`Done. Next: ${formatDue(date, task.due_time, todayLocal()).label} (${r})`, () => undoCompletion(completion))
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
        toast('1 task completed', () => undoCompletion(completion))
      }
    },
    [send, toast, undoCompletion],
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
      toasts,
      dismissToast,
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
    [status, data, today, toasts, quickAdd, openTaskId],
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
