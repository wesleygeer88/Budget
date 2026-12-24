import { useEffect, type ReactNode } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { dialogOpen } from '../../core/dialogKeys'
import type { LifeModule } from '../../core/module'
import { NotFound } from '../../core/NotFound'
import { SectionTabs } from '../../core/SectionTabs'
import { useAsked } from '../../core/useAsked'
import { tasksHelp } from './help'
import { useFindTasks } from './lib/find'
import { TasksProvider, useTasks } from './lib/store'
import { useListKeys } from './lib/useListKeys'
import { EditDialog } from './components/EditDialog'
import { SelectBar } from './components/SelectBar'
import { TasksSidebar } from './components/Sidebar'
import { QuickAddDialog, TaskDetail } from './components/TaskDetail'
import { BrowsePage } from './pages/BrowsePage'
import { DeletedPage, TaskLink } from './pages/DeletedPage'
import { ProjectView } from './pages/ProjectView'
import { TodayView, UpcomingView } from './pages/DateViews'
import { FilterPage, FiltersPage, LabelPage } from './pages/FiltersPage'
import { ArchivedPage, AssignedView, CompletedView, SearchView } from './pages/OtherPages'
import './tasks.css'

/** Q adds a task from anywhere in the app. */
function useQuickAddKey() {
  const { openQuickAdd } = useTasks()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (el.closest('input, textarea, select, [contenteditable]') || e.metaKey || e.ctrlKey || e.altKey) return
      if ((e.key === 'q' || e.key === 'Q') && !dialogOpen()) {
        e.preventDefault()
        openQuickAdd()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [openQuickAdd])
}

function TasksRoot() {
  const { status, openQuickAdd, edit } = useTasks()
  useListKeys()
  useAsked('add', () => openQuickAdd())
  useAsked('goals', () => edit({ kind: 'settings' }), status === 'ready')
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
      <SectionTabs tabs={TABS} help="tasks" />
      <Routes>
        <Route index element={<Navigate to="today" replace />} />
        <Route path="inbox" element={<ProjectView inbox />} />
        <Route path="today" element={<TodayView />} />
        <Route path="upcoming" element={<UpcomingView />} />
        <Route path="projects/:id" element={<ProjectView />} />
        <Route path="labels" element={<FiltersPage />} />
        <Route path="labels/:id" element={<LabelPage />} />
        <Route path="filters/:id" element={<FilterPage />} />
        <Route path="assigned" element={<AssignedView />} />
        <Route path="archived" element={<ArchivedPage />} />
        <Route path="completed" element={<CompletedView />} />
        <Route path="deleted" element={<DeletedPage />} />
        <Route path="task/:id" element={<TaskLink />} />
        <Route path="search" element={<SearchView />} />
        <Route path="browse" element={<BrowsePage />} />
        <Route path="*" element={<NotFound to="/tasks/today" back="Go to Today" />} />
      </Routes>
      <AddTaskButton />
      <SelectBar />
    </>
  )
}

const TABS = [
  { to: '/tasks/today', label: 'Today' },
  { to: '/tasks/inbox', label: 'Inbox' },
  { to: '/tasks/upcoming', label: 'Upcoming' },
  { to: '/tasks/browse', label: 'Browse', holds: ['projects', 'labels', 'filters', 'assigned', 'archived', 'completed', 'deleted'].map((p) => `/tasks/${p}`) },
]

const PAGES = [
  ...TABS.slice(0, 3),
  { to: '/tasks/assigned', label: 'Assigned to me' },
  { to: '/tasks/labels', label: 'Filters & labels' },
  { to: '/tasks/completed', label: 'Completed' },
  { to: '/tasks/completed?goals=1', label: 'Goals and reminders' },
  { to: '/tasks/archived', label: 'Archived projects' },
  { to: '/tasks/deleted', label: 'Recently deleted' },
]

/** The round + at the bottom right of every Tasks page on phones. */
function AddTaskButton() {
  const { openQuickAdd, selected } = useTasks()
  if (selected) return null
  return (
    <button type="button" className="fab" aria-label="Add task" onClick={() => openQuickAdd()}>
      +
    </button>
  )
}

function Overlays() {
  useQuickAddKey()
  return (
    <>
      <TaskDetail />
      <QuickAddDialog />
      <EditDialog />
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
  pages: PAGES,
  Sidebar: TasksSidebar,
  useFind: useFindTasks,
  help: tasksHelp,
}
