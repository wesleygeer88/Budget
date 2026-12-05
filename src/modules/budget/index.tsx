import { NavLink, Navigate, Route, Routes } from 'react-router-dom'
import type { LifeModule } from '../../core/module'
import { BudgetProvider, useBudget } from './lib/store'
import { MonthPage } from './pages/MonthPage'
import { BanksPage } from './pages/BanksPage'
import { ClosePage } from './pages/ClosePage'
import { ImportPage } from './pages/ImportPage'
import { HistoryPage } from './pages/HistoryPage'
import { SetupPage } from './pages/SetupPage'
import './budget.css'

const TABS = [
  { to: 'month', label: 'Month' },
  { to: 'banks', label: 'Banks' },
  { to: 'import', label: 'Import' },
  { to: 'close', label: 'Month end' },
  { to: 'history', label: 'History' },
  { to: 'setup', label: 'Setup' },
]

const SYNC_LABEL = {
  local: 'Saved in this browser',
  connecting: 'Connecting…',
  synced: 'Saved · shared',
  saving: 'Saving…',
  error: "Couldn't save, retrying on next change",
} as const

function SyncPill() {
  const { sync } = useBudget()
  return <span className={`sync sync-${sync}`}>{SYNC_LABEL[sync]}</span>
}

function BudgetRoot() {
  return (
    <BudgetProvider>
      <nav className="subnav">
        {TABS.map((t) => (
          <NavLink key={t.to} to={t.to}>
            {t.label}
          </NavLink>
        ))}
        <SyncPill />
      </nav>
      <Routes>
        <Route index element={<Navigate to="month" replace />} />
        <Route path="month" element={<MonthPage />} />
        <Route path="banks" element={<BanksPage />} />
        <Route path="import" element={<ImportPage />} />
        <Route path="close" element={<ClosePage />} />
        <Route path="history" element={<HistoryPage />} />
        <Route path="setup" element={<SetupPage />} />
      </Routes>
    </BudgetProvider>
  )
}

export const budgetModule: LifeModule = {
  id: 'budget',
  name: 'Budget',
  icon: '💵',
  path: '/budget',
  Root: BudgetRoot,
  sections: TABS.map((t) => ({ path: t.to, label: t.label })),
}
