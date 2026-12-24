import { useMemo } from 'react'
import { findAmong, type Findable, type Findings } from '../../../core/find'
import { byDue } from './arrange'
import { formatDue } from './dates'
import type { Project, Task, TasksData } from './model'
import { useTasks } from './store'

/** What Search can find in Tasks: open tasks (the most pressing first), projects, filters and labels, then what's done. */
export function tasksToFind(data: TasksData, open: Task[], projects: Project[], today: string): Findable[] {
  const name = (list: { id: string; name: string }[], id: string | null) => list.find((x) => x.id === id)?.name ?? ''
  const comments = new Map<string, string>()
  for (const c of data.comments) comments.set(c.task_id, `${comments.get(c.task_id) ?? ''} ${c.text}`)
  const task = (t: Task, icon: string, when: string | null | undefined): Findable => ({
    key: t.id,
    icon,
    label: t.content,
    detail: [when, name(data.projects, t.project_id) || 'Inbox'].filter(Boolean).join(' · '),
    to: `/tasks/task/${t.id}`,
    text: [t.description, ...t.labels.map((l) => name(data.labels, l)), data.people.find((p) => p.email === t.assignee)?.name, comments.get(t.id)].join(' '),
  })
  const day = (at: string) => new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  return [
    ...[...open].sort(byDue).map((t) => task(t, '○', t.due_date && formatDue(t.due_date, t.due_time, today).label)),
    ...projects.map((p) => ({ key: p.id, icon: '#', label: p.name, detail: 'Project', to: `/tasks/projects/${p.id}` })),
    ...data.filters.map((f) => ({ key: f.id, icon: '≡', label: f.name, detail: 'Filter', to: `/tasks/filters/${f.id}`, text: f.query })),
    ...data.labels.map((l) => ({ key: l.id, icon: '@', label: l.name, detail: 'Label', to: `/tasks/labels/${l.id}` })),
    ...data.tasks
      .filter((t) => t.completed_at)
      .sort((a, b) => b.completed_at!.localeCompare(a.completed_at!))
      .map((t) => task(t, '✓', `Done ${day(t.completed_at!)}`)),
  ]
}

export function useFindTasks(query: string): Findings {
  const { data, open, projects, today, openQuickAdd } = useTasks()
  const all = useMemo(() => tasksToFind(data, open, projects.map((p) => p.project), today), [data, open, projects, today])
  const found = useMemo(() => findAmong(all, query), [all, query])
  return {
    found,
    more: found.length > 5 ? { label: `All ${found.length} in Tasks`, to: `/tasks/search?q=${encodeURIComponent(query)}` } : undefined,
    add: [{ label: 'Add task', words: 'new to-do todo quick', run: () => openQuickAdd() }],
    make: { label: `Add task “${query}”`, run: () => openQuickAdd({ content: query }) },
  }
}
