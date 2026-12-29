import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { startKnown, underWay } from '../lib/start'
import { useBudget } from '../lib/store'
import { startTitle } from './StartDialog'
import { Card } from './ui'

/** What a new budget needs, at the top of Month until they're all done. */
export function useGettingStarted() {
  const { data } = useBudget()
  const has = (kind: 'income' | 'expense') => data.totals.some((t) => t.kind === kind)
  const steps = {
    amounts: data.categories.some((c) => !c.archived && (c.amount || c.target)),
    stand: startKnown(data),
    pay: has('income'),
    purchase: has('expense'),
  }
  return { steps, needed: !(steps.amounts && steps.pay && steps.purchase && (steps.stand || underWay(data))) }
}

export function GettingStarted({ lastMonth, onStand, onPay, onPurchase }: { lastMonth: string; onStand(): void; onPay(): void; onPurchase(): void }) {
  const { steps } = useGettingStarted()
  const { data } = useBudget()
  return (
    <Card title="Getting started" className="begin">
      <ol>
        <Step done={steps.amounts} title="Say what a month costs" action={<Link to="/budget/setup">Setup</Link>}>
          Put your own bills, everyday spending and savings in Setup, each with its amount.
        </Step>
        <Step
          done={steps.stand}
          title="Say where you stand"
          action={
            <button type="button" className="small" onClick={onStand}>
              {startTitle(data.settings.startMonth)}
            </button>
          }
        >
          Once, before you begin: what's in your accounts, what you owe on cards, and how much of it is for each bank.
        </Step>
        <Step
          done={steps.pay}
          title={`Add your pay from ${lastMonth}`}
          action={
            <button type="button" className="small" onClick={onPay}>
              Add last month's pay
            </button>
          }
        >
          What came in last month is what this month is paid from.
        </Step>
        <Step
          done={steps.purchase}
          title="Add what you spend"
          action={
            <button type="button" className="small" onClick={onPurchase}>
              Add a purchase
            </button>
          }
        >
          Type it in when you buy something, or press Import for a receipt or a statement from your bank.
        </Step>
      </ol>
    </Card>
  )
}

function Step({ done, title, action, children }: { done: boolean; title: string; action: ReactNode; children: ReactNode }) {
  return (
    <li className={done ? 'done' : undefined}>
      <span className="begin-mark" aria-label={done ? 'Done' : undefined}>
        {done && '✓'}
      </span>
      <span className="begin-text">
        <strong>{title}</strong>
        {!done && <span>{children}</span>}
      </span>
      {!done && action}
    </li>
  )
}
