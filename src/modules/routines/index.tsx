import type { ReactNode } from 'react'
import { Link, NavLink, Route, Routes } from 'react-router-dom'
import type { LifeModule } from '../../core/module'
import { NotFound } from '../../core/NotFound'
import { SectionTabs } from '../../core/SectionTabs'
import { PlayerOverlay } from './components/Player'
import { colorOf } from './components/bits'
import { routinesHelp } from './help'
import { byTime } from './lib/derive'
import { useFindRoutines } from './lib/find'
import { RoutinesProvider, useRoutines } from './lib/store'
import { AllRoutinesPage, NewRoutinePage } from './pages/NewRoutinePage'
import { RoutinePage } from './pages/RoutinePage'
import { StatsPage } from './pages/StatsPage'
import { TodayPage } from './pages/TodayPage'
import { WeekPage } from './pages/WeekPage'
import './routines.css'

function RoutinesRoot() {
  const { status } = useRoutines()
  if (status === 'loading') return <div className="rt-page muted">Loading routines…</div>
  if (status === 'offline')
    return (
      <div className="rt-page">
        <h1>Routines</h1>
        <p className="muted">Routines are saved on the app's server, which this copy of the app can't reach. Open the app at its web address to use them.</p>
      </div>
    )
  return (
    <>
      <SectionTabs tabs={TABS} help="routines">
        <Link to="/routines/new" className="round-link add" aria-label="New routine">
          +
        </Link>
      </SectionTabs>
      <Routes>
        <Route index element={<TodayPage />} />
        <Route path="all" element={<AllRoutinesPage />} />
        <Route path="new" element={<NewRoutinePage />} />
        <Route path="r/:id" element={<RoutinePage />} />
        <Route path="week" element={<WeekPage />} />
        <Route path="stats" element={<StatsPage />} />
        <Route path="*" element={<NotFound to="/routines" back="Go to today's routines" />} />
      </Routes>
    </>
  )
}

const TABS = [
  { to: '/routines', label: 'Today', end: true },
  { to: '/routines/all', label: 'Routines', holds: ['/routines/r/', '/routines/new'] },
  { to: '/routines/week', label: 'Week' },
  { to: '/routines/stats', label: 'Stats' },
]

function RoutinesSidebar() {
  const { data, status, mine } = useRoutines()
  if (status === 'offline') return null
  const list = data.routines.filter((r) => !r.archived && mine(r)).sort(byTime)
  return (
    <div className="tasks-side">
      <NavLink to="/routines" end className="nav-section">
        Today
      </NavLink>
      <NavLink to="/routines/week" className="nav-section">
        Week
      </NavLink>
      <NavLink to="/routines/stats" className="nav-section">
        Stats
      </NavLink>
      <div className="side-head">
        <NavLink to="/routines/all" className="rt-side-all">
          Routines
        </NavLink>
        <Link to="/routines/new" className="rt-side-add" aria-label="New routine" title="New routine">
          +
        </Link>
      </div>
      {list.map((r) => (
        <NavLink key={r.id} to={`/routines/r/${r.id}`} className="nav-section project-link">
          <span className="rt-side-emoji" style={{ ['--rt-color' as string]: colorOf(r.color) }}>
            {r.emoji}
          </span>{' '}
          <span className="pname">{r.name}</span>
        </NavLink>
      ))}
    </div>
  )
}

function Provider({ children }: { children: ReactNode }) {
  return (
    <RoutinesProvider>
      {children}
      <PlayerOverlay />
    </RoutinesProvider>
  )
}

export const routinesModule: LifeModule = {
  id: 'routines',
  name: 'Routines',
  icon: '🔁',
  path: '/routines',
  Root: RoutinesRoot,
  Provider,
  pages: TABS,
  Sidebar: RoutinesSidebar,
  useFind: useFindRoutines,
  help: routinesHelp,
}
