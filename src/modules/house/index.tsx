import { Link, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import type { LifeModule } from '../../core/module'
import { NotFound } from '../../core/NotFound'
import { SectionTabs } from '../../core/SectionTabs'
import { houseHelp } from './help'
import { HouseProvider, useHouse } from './lib/store'
import { AskPage } from './pages/AskPage'
import { ContactsPage } from './pages/ContactsPage'
import { DeletedPage } from './pages/DeletedPage'
import { InfoPage } from './pages/InfoPage'
import { JobsPage } from './pages/JobsPage'
import { MaintenancePage } from './pages/MaintenancePage'
import { ProvidersPage } from './pages/ProvidersPage'
import { ThingsPage } from './pages/ThingsPage'
import './house.css'

const PAGES = [
  { to: '/house', label: 'Ask', end: true },
  { to: '/house/things', label: 'Things' },
  { to: '/house/info', label: 'House info' },
  { to: '/house/maintenance', label: 'Maintenance' },
  { to: '/house/jobs', label: 'Repairs and projects' },
  { to: '/house/contractors', label: 'Contractors' },
  { to: '/house/utilities', label: 'Utilities' },
]

function HouseRoot() {
  const { status, data } = useHouse()
  const { pathname } = useLocation()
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
      <SectionTabs tabs={PAGES} help="house" />
      <Routes>
        <Route index element={<AskPage />} />
        <Route path="things" element={<ThingsPage />} />
        <Route path="info" element={<InfoPage />} />
        <Route path="maintenance" element={<MaintenancePage />} />
        <Route path="jobs" element={<JobsPage />} />
        <Route path="contractors" element={<ContactsPage />} />
        <Route path="utilities" element={<ProvidersPage />} />
        <Route path="deleted" element={<DeletedPage />} />
        <Route path="*" element={<NotFound to="/house" back="Go to Ask the house" />} />
      </Routes>
      {data.deleted.length > 0 && !/^\/house\/?(deleted)?$/.test(pathname) && (
        <p className="hs-foot small">
          <Link to="/house/deleted">Recently deleted ({data.deleted.length})</Link>
        </p>
      )}
    </>
  )
}

function HouseSidebar() {
  return (
    <>
      {PAGES.map((p) => (
        <NavLink key={p.to} to={p.to} end={p.end} className="nav-section">
          {p.label}
        </NavLink>
      ))}
    </>
  )
}

export const houseModule: LifeModule = {
  id: 'house',
  name: 'House',
  icon: '🏠',
  path: '/house',
  Root: HouseRoot,
  Provider: HouseProvider,
  Sidebar: HouseSidebar,
  help: houseHelp,
}
