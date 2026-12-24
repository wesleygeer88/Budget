import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useConfirm, useToast } from '../../../core/feedback'
import { api } from '../../../core/server'
import { byDue } from '../lib/arrange'
import { addDays, todayLocal } from '../lib/dates'
import { COMPLETED_PAGE, type Completion } from '../lib/model'
import { projectTree } from '../lib/projects'
import { useFindTasks } from '../lib/find'
import { useTasks } from '../lib/store'
import { Dot } from '../components/bits'
import { Goals } from '../components/Goals'
import { SelectButton } from '../components/SelectBar'
import { EmptyState, FlatList } from '../components/TaskList'
import { FilterView } from './DateViews'

export function AssignedView() {
  const { data } = useTasks()
  return <FilterView view="assigned" title="Assigned to me" filter={(t) => !!data.me && t.assignee === data.me} empty="Nothing assigned to you" defaults={{ assignee: data.me }} />
}

/** Every task with these words (name, description, comments), open and done, plus projects, filters and labels. Search (Ctrl+K) leads here for the whole list. */
export function SearchView() {
  const { data, open, projects } = useTasks()
  const [params, setParams] = useSearchParams()
  const typed = params.get('q') ?? ''
  const fits = new Set(useFindTasks(typed).found.map((f) => f.key))
  const found = open.filter((t) => fits.has(t.id))
  const done = data.tasks.filter((t) => t.completed_at && fits.has(t.id)).sort((a, b) => b.completed_at!.localeCompare(a.completed_at!))
  const places = [
    ...projects.map(({ project: p }) => ({ ...p, to: `projects/${p.id}` })),
    ...data.filters.map((f) => ({ ...f, to: `filters/${f.id}` })),
    ...data.labels.map((l) => ({ ...l, name: `@${l.name}`, to: `labels/${l.id}` })),
  ].filter((x) => fits.has(x.id))
  return (
    <div className="tasks-page">
      <header className="tasks-head">
        <h1>Search tasks</h1>
        <span className="muted small">{found.length || ''}</span>
        <span className="head-actions">
          <SelectButton />
        </span>
      </header>
      <input
        className="task-search"
        type="search"
        aria-label="Search tasks"
        placeholder="A word from its name, description or comments"
        autoFocus={!typed}
        value={typed}
        onChange={(e) => setParams(e.target.value ? { q: e.target.value } : {}, { replace: true })}
      />
      {places.length > 0 && (
        <p className="places">
          {places.map((x) => (
            <Link key={x.id} to={`/tasks/${x.to}`} className="chip-btn">
              <Dot color={x.color} /> {x.name}
            </Link>
          ))}
        </p>
      )}
      <section className="task-group">
        <FlatList tasks={found.sort(byDue)} />
      </section>
      {typed.trim() && !found.length && !places.length && <EmptyState title="No open tasks match" />}
      {done.length > 0 && (
        <section className="task-group">
          <header className="section-head">
            <h2>Completed</h2>
            <span className="muted small">{done.length}, last 30 days</span>
          </header>
          <FlatList tasks={done} />
        </section>
      )}
    </div>
  )
}

/** Projects that were put away, with the ones inside them. */
export function ArchivedPage() {
  const { data, archiveProject, deleteProject } = useTasks()
  const confirm = useConfirm()
  const outer = projectTree(data.projects.filter((p) => p.archived))
  const tasks = (id: string) => {
    const n = data.tasks.filter((t) => t.project_id === id && !t.completed_at).length
    return n ? `${n} open task${n === 1 ? '' : 's'}` : 'No open tasks'
  }
  return (
    <div className="tasks-page">
      <header className="tasks-head">
        <h1>Archived projects</h1>
      </header>
      <p className="hint">Put away, not deleted. Their tasks don't show in Today, Upcoming, search or filters.</p>
      <ul className="plain-list">
        {outer.map(({ project: p }) => (
          <li key={p.id}>
            <Dot color={p.color} />
            <Link to={`/tasks/projects/${p.id}`}>{p.name}</Link>
            <span className="muted small">{tasks(p.id)}</span>
            <span className="spacer" />
            <button type="button" className="small" onClick={() => archiveProject(p.id, false)}>
              Unarchive
            </button>
            <button
              type="button"
              className="small danger"
              onClick={async () => {
                if (await confirm({ title: `Delete “${p.name}”?`, text: 'Its tasks go too. It stays in Recently deleted for 30 days.', confirm: 'Delete', danger: true })) deleteProject(p.id)
              }}
            >
              Delete
            </button>
          </li>
        ))}
      </ul>
      {!outer.length && <EmptyState title="Nothing archived" hint="A project's ⋯ menu has Archive, for when it's finished or on hold." />}
    </div>
  )
}

/** Your goals, and everything either of you finished, newest first. */
export function CompletedView() {
  const { data, today, undoCompletion, openTask } = useTasks()
  const toast = useToast()
  /** Fetched with Show older. */
  const [older, setOlder] = useState<Completion[]>([])
  const [end, setEnd] = useState(false)
  /** Only what this person finished; empty for everyone. */
  const [who, setWho] = useState('')
  const last = data.completions.at(-1)?.completed_at ?? ''
  const all = [...data.completions, ...older.filter((c) => c.completed_at < last)]
  const showOlder = async () => {
    try {
      const { completions } = await api<{ completions: Completion[] }>('GET', `/tasks/completions?before=${encodeURIComponent(all[all.length - 1].completed_at)}`)
      setOlder([...older, ...completions])
      setEnd(completions.length < COMPLETED_PAGE)
    } catch (e) {
      toast(`Couldn't get them: ${(e as Error).message}`, { bad: true })
    }
  }
  const shown = who ? all.filter((c) => c.completed_by === who) : all
  const byDay = new Map<string, Completion[]>()
  for (const c of shown) {
    const day = todayLocal(new Date(c.completed_at))
    byDay.set(day, [...(byDay.get(day) ?? []), c])
  }
  const heading = (day: string) => {
    if (day === today) return 'Today'
    if (day === addDays(today, -1)) return 'Yesterday'
    return new Date(`${day}T12:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }) })
  }
  const person = (email: string | null) => (email ? (data.people.find((p) => p.email === email)?.name ?? email) : '')
  return (
    <div className="tasks-page">
      <header className="tasks-head wraps">
        <h1>Completed</h1>
        {data.people.length > 1 && (
          <select className="push" aria-label="Who" value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="">Everyone</option>
            {data.people.map((p) => (
              <option key={p.email} value={p.email}>
                {p.name}
              </option>
            ))}
          </select>
        )}
        <Link className="small push" to="/tasks/deleted">
          Recently deleted
        </Link>
      </header>
      <Goals />
      {[...byDay].map(([day, list]) => (
        <section key={day} className="task-group">
          <header className="section-head">
            <h2>{heading(day)}</h2>
            <span className="muted small">{list.length}</span>
          </header>
          {list.map((c) => {
            const project = data.projects.find((p) => p.id === c.project_id)
            // Only the latest completion of a task can be undone (repeating tasks complete many times).
            const task = data.tasks.find((t) => t.id === c.task_id)
            const latest = task && data.completions.find((x) => x.task_id === c.task_id) === c
            return (
              <div key={c.id} className="done-row">
                <span className="check done static" aria-hidden>
                  <svg viewBox="0 0 16 16">
                    <path d="M4.5 8.2l2.3 2.3 4.7-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
                <span className="done-text">
                  {task ? (
                    <button type="button" className="done-name" onClick={() => openTask(task.id)}>
                      {c.content}
                    </button>
                  ) : (
                    c.content
                  )}
                  <span className="muted small">
                    {' '}
                    · {person(c.completed_by)} · {new Date(c.completed_at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })} ·{' '}
                    {project?.name ?? 'Inbox'}
                  </span>
                </span>
                {latest && (
                  <button type="button" className="link small" onClick={() => undoCompletion(c)}>
                    Undo
                  </button>
                )}
              </div>
            )
          })}
        </section>
      ))}
      {!shown.length && <EmptyState title={who ? `Nothing by ${person(who)} here` : 'Nothing completed yet'} />}
      {!end && data.completions.length >= COMPLETED_PAGE && (
        <button type="button" className="add-section" onClick={showOlder}>
          <span>Show older</span>
        </button>
      )}
    </div>
  )
}
