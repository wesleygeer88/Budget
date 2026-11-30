import type { LifeModule } from '../../core/module'

function BudgetRoot() {
  return (
    <section>
      <h1>Budget</h1>
      <p>Coming in v1: month view, quick add, savings banks, goals and year summary.</p>
    </section>
  )
}

export const budgetModule: LifeModule = {
  id: 'budget',
  name: 'Budget',
  icon: '💵',
  path: '/budget',
  Root: BudgetRoot,
}
