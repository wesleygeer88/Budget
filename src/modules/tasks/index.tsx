import { useEffect, useState, type ReactNode } from 'react'
import { NavLink, Navigate, Route, Routes, useNavigate } from 'react-router-dom'
import type { LifeModule } from '../../core/module'
import { TasksProvider, useTasks } from './lib/store'
import { Dot } from './components/bits'
import { QuickAddDialog, TaskDetail, Toasts } from './components/TaskDetail'
import { ProjectView } from './pages/ProjectView'
import { TodayView, UpcomingView } from './pages/DateViews'
import { AssignedView, CompletedView, LabelsPage, LabelView, PriorityView, SearchView } from './pages/OtherPages'
import './tasks.css'

function useShortcuts() {
  const { openQuickAdd, quickAdd, openTaskId } = useTasks()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (el.closest('input, textarea, select, [contenteditable]') || e.metaKey || e.ctrlKey || e.altKey) return
      if ((e.key === 'q' || e.key === 'Q') && !quickAdd.open && !openTaskId) {
        e.preventDefault()
        openQuickAdd()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [openQuickAdd, quickAdd.open, openTaskId])
}

function TasksRoot() {
  const { status } = useTasks()
  if (status === 'loading') return <div className="tasks-page muted">Loading tasks…</div>
  if (status === 'offline')
    return (
      <div className="tasks-page">
        <h1>Tasks</h1>
        <p className="muted">Tasks are saved on the app's server, which this copy of the app can't reach. Open the app at its web address to use them.</p>
      </div>
    )
  return (
    <>
      <MobileNav />
      <Routes>
        <Route index element={<Navigate to="today" replace />} />
        <Route path="inbox" element={<ProjectView inbox />} />
        <Route path="today" element={<TodayView />} />
        <Route path="upcoming" element={<UpcomingView />} />
        <Route path="projects/:id" element={<ProjectView />} />
        <Route path="labels" element={<LabelsPage />} />
        <Route path="labels/:id" element={<LabelView />} />
        <Route path="assigned" element={<AssignedView />} />
        <Route path="priority" element={<PriorityView />} />
        <Route path="completed" element={<CompletedView />} />
        <Route path="search" element={<SearchView />} />
      </Routes>
    </>
  )
}

/** Shown on narrow screens, where the main sidebar is hidden. */
function MobileNav() {
  const { data, openQuickAdd } = useTasks()
  const navigate = useNavigate()
  return (
    <nav className="tasks-mobile-nav">
      <NavLink to="/tasks/inbox">Inbox</NavLink>
      <NavLink to="/tasks/today">Today</NavLink>
      <NavLink to="/tasks/upcoming">Upcoming</NavLink>
      <select aria-label="Project" value="" onChange={(e) => e.target.value && navigate(e.target.value)}>
        <option value="">Projects…</option>
        {data.projects.filter((p) => !p.archived).map((p) => (
          <option key={p.id} value={`/tasks/projects/${p.id}`}>
            {p.name}
          </option>
        ))}
        <option value="/tasks/labels">Labels</option>
        <option value="/tasks/completed">Completed</option>
      </select>
      <button type="button" className="primary small" onClick={() => openQuickAdd()}>
        + Add
      </button>
    </nav>
  )
}

/** Tasks part of the main sidebar: views, then projects. */
function TasksSidebar() {
  const { data, today, openQuickAdd, addProject, status } = useTasks()
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const [adding, setAdding] = useState(false)
  if (status === 'offline') return null
  const open = data.tasks.filter((t) => !t.completed_at)
  const n = (x: number) => (x ? <span className="count">{x}</span> : null)
  const todayCount = open.filter((t) => t.due_date && t.due_date <= today).length
  const overdue = open.some((t) => t.due_date && t.due_date < today)
  const projects = data.projects.filter((p) => !p.archived)
  return (
    <div className="tasks-side">
      <button type="button" className="side-add" onClick={() => openQuickAdd()} title="Add task (Q)">
        <span className="plus">+</span> Add task
      </button>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          navigate(`/tasks/search?q=${encodeURIComponent(q)}`)
        }}
      >
        <input className="side-search" type="search" placeholder="Search tasks" value={q} onChange={(e) => setQ(e.target.value)} />
      </form>
      <NavLink to="/tasks/inbox" className="nav-section">
        Inbox {n(open.filter((t) => !t.project_id && !t.parent_id).length)}
      </NavLink>
      <NavLink to="/tasks/today" className="nav-section">
        Today <span className={overdue ? 'count over' : 'count'}>{todayCount || ''}</span>
      </NavLink>
      <NavLink to="/tasks/upcoming" className="nav-section">
        Upcoming
      </NavLink>
      <NavLink to="/tasks/assigned" className="nav-section">
        Assigned to me {n(open.filter((t) => data.me && t.assignee === data.me).length)}
      </NavLink>
      <NavLink to="/tasks/labels" end={false} className="nav-section">
        Labels
      </NavLink>
      <NavLink to="/tasks/completed" className="nav-section">
        Completed
      </NavLink>
      <div className="side-head">
        <span>Projects</span>
        <button type="button" className="icon" aria-label="Add project" title="Add project" onClick={() => setAdding(true)}>
          +
        </button>
      </div>
      {adding && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const name = (new FormData(e.currentTarget).get('name') as string).trim()
            setAdding(false)
            if (name) navigate(`/tasks/projects/${addProject({ name }).id}`)
          }}
        >
          <input
            name="name"
            className="side-search"
            autoFocus
            placeholder="Project name"
            onBlur={(e) => !e.target.value && setAdding(false)}
            onKeyDown={(e) => e.key === 'Escape' && setAdding(false)}
          />
        </form>
      )}
      {projects.map((p) => (
        <NavLink key={p.id} to={`/tasks/projects/${p.id}`} className="nav-section project-link">
          <Dot color={p.color} /> <span className="pname">{p.name}</span> {n(open.filter((t) => t.project_id === p.id && !t.parent_id).length)}
        </NavLink>
      ))}
    </div>
  )
}

function Overlays() {
  useShortcuts()
  return (
    <>
      <TaskDetail />
      <QuickAddDialog />
      <Toasts />
    </>
  )
}

function Provider({ children }: { children: ReactNode }) {
  return (
    <TasksProvider>
      {children}
      <Overlays />
    </TasksProvider>
  )
}

export const tasksModule: LifeModule = {
  id: 'tasks',
  name: 'Tasks',
  icon: '✅',
  path: '/tasks',
  Root: TasksRoot,
  Provider,
  Sidebar: TasksSidebar,
}
