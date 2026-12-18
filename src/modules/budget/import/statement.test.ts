import { describe, expect, it } from 'vitest'
import { applyMapping, guessMapping } from './statement'

describe('guessMapping spending sign', () => {
  it('treats negatives as spending on a bank download', () => {
    const rows = [['Date', 'Description', 'Amount'], ['12/01/2026', 'GROCERY', -40], ['12/02/2026', 'PAYROLL', 2000], ['12/03/2026', 'GAS', -30]]
    const m = guessMapping(rows)
    expect(m.negativeIsSpending).toBe(true)
    expect(applyMapping(rows, m).rows.map((r) => r.outflow)).toEqual([40, -2000, 30])
  })

  it('treats positives as spending on a card download', () => {
    const rows = [['Transaction Date', 'Description', 'Amount'], ['12/16/2026', 'TARGET', '25.10'], ['12/17/2026', 'SHEETZ', '40.00'], ['12/20/2026', 'PAYMENT THANK YOU', '-65.10']]
    const m = guessMapping(rows)
    expect(m.negativeIsSpending).toBe(false)
    expect(applyMapping(rows, m).rows.map((r) => r.outflow)).toEqual([25.1, 40, -65.1])
  })
})
