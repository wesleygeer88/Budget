import type { ReactNode } from 'react'
import { NavLink, Route, Routes } from 'react-router-dom'
import type { LifeModule } from '../../core/module'
import { Toast } from './components/ui'
import { HouseProvider, useHouse } from './lib/store'
import { AskPage } from './pages/AskPage'
import { ContactsPage } from './pages/ContactsPage'
import { InfoPage } from './pages/InfoPage'
import { JobsPage } from './pages/JobsPage'
import { MaintenancePage } from './pages/MaintenancePage'
import { ProvidersPage } from './pages/ProvidersPage'
import { ThingsPage } from './pages/ThingsPage'
import './house.css'

const PAGES = [
  { path: '', label: 'Ask' },
  { path: 'things', label: 'Things' },
  { path: 'info', label: 'House info' },
  { path: 'maintenance', label: 'Maintenance' },
  { path: 'jobs', label: 'Repairs and projects' },
  { path: 'contractors', label: 'Contractors' },
  { path: 'utilities', label: 'Utilities' },
]

function HouseRoot() {
  const { status } = useHouse()
  if (status === 'loading') return <div className="hs-page muted">Loading the house…</div>
  if (status === 'offline')
    return (
      <div className="hs-page">
        <h1>House</h1>
        <p className="muted">The house record is saved on the app's server, which this copy of the app can't reach. Open the app at its web address to use it.</p>
      </div>
    )
  return (
    <>
      <nav className="tasks-mobile-nav hs-mobile-nav">
        {PAGES.map((p) => (
          <NavLink key={p.path} to={`/house/${p.path}`} end={!p.path}>
            {p.label}
          </NavLink>
        ))}
      </nav>
      <Routes>
        <Route index element={<AskPage />} />
        <Route path="things" element={<ThingsPage />} />
        <Route path="info" element={<InfoPage />} />
        <Route path="maintenance" element={<MaintenancePage />} />
        <Route path="jobs" element={<JobsPage />} />
        <Route path="contractors" element={<ContactsPage />} />
        <Route path="utilities" element={<ProvidersPage />} />
      </Routes>
    </>
  )
}

function HouseSidebar() {
  return (
    <>
      {PAGES.map((p) => (
        <NavLink key={p.path} to={`/house/${p.path}`} end={!p.path} className="nav-section">
          {p.label}
        </NavLink>
      ))}
    </>
  )
}

function Provider({ children }: { children: ReactNode }) {
  return (
    <HouseProvider>
      {children}
      <Toast />
    </HouseProvider>
  )
}

export const houseModule: LifeModule = {
  id: 'house',
  name: 'House',
  icon: '🏠',
  path: '/house',
  Root: HouseRoot,
  Provider,
  Sidebar: HouseSidebar,
}
