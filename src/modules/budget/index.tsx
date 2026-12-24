import { Navigate, Route, Routes } from 'react-router-dom'
import type { LifeModule } from '../../core/module'
import { NotFound } from '../../core/NotFound'
import { SectionTabs } from '../../core/SectionTabs'
import { budgetHelp } from './help'
import { useFindBudget } from './lib/find'
import { BudgetProvider } from './lib/store'
import { MonthPage } from './pages/MonthPage'
import { BankPage } from './pages/BankPage'
import { BanksPage } from './pages/BanksPage'
import { ClosePage } from './pages/ClosePage'
import { ImportPage } from './pages/ImportPage'
import { HistoryPage } from './pages/HistoryPage'
import { SetupPage } from './pages/SetupPage'
import { TransactionsPage } from './pages/TransactionsPage'
import './budget.css'

const PAGES = [
  { to: 'month', label: 'Month' },
  { to: 'transactions', label: 'Transactions' },
  { to: 'banks', label: 'Banks' },
  { to: 'import', label: 'Import' },
  { to: 'close', label: 'Month end' },
  { to: 'history', label: 'History' },
  { to: 'setup', label: 'Setup' },
].map((p) => ({ ...p, to: `/budget/${p.to}` }))

function BudgetRoot() {
  return (
    <BudgetProvider>
      <SectionTabs tabs={PAGES} help="budget" />
      <Routes>
        <Route index element={<Navigate to="month" replace />} />
        <Route path="month" element={<MonthPage />} />
        <Route path="transactions" element={<TransactionsPage />} />
        <Route path="banks" element={<BanksPage />} />
        <Route path="banks/:id" element={<BankPage />} />
        <Route path="import" element={<ImportPage />} />
        <Route path="close" element={<ClosePage />} />
        <Route path="history" element={<HistoryPage />} />
        <Route path="setup" element={<SetupPage />} />
        <Route path="*" element={<NotFound to="/budget" back="Go to this month's budget" />} />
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
  pages: PAGES,
  useFind: useFindBudget,
  help: budgetHelp,
}
