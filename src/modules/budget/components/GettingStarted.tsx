import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useBudget } from '../lib/store'
import { Card } from './ui'

/** The three things a new budget needs, at the top of Month until they're all done. */
export function useGettingStarted() {
  const { data } = useBudget()
  const has = (kind: 'income' | 'expense') => data.totals.some((t) => t.kind === kind)
  const steps = {
    amounts: data.categories.some((c) => !c.archived && (c.amount || c.target)),
    pay: has('income'),
    purchase: has('expense'),
  }
  return { steps, needed: !Object.values(steps).every(Boolean) }
}

export function GettingStarted({ lastMonth, onPay, onPurchase }: { lastMonth: string; onPay(): void; onPurchase(): void }) {
  const { steps } = useGettingStarted()
  return (
    <Card title="Getting started" className="begin">
      <ol>
        <Step done={steps.amounts} title="Say what a month costs" action={<Link to="/budget/setup">Setup</Link>}>
          Put your own bills, everyday spending and savings in Setup, each with its amount.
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
