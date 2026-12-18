import { describe, expect, it } from 'vitest'
import { isUtility, parseAmount, utilityLogTxn } from './utilities'

describe('isUtility', () => {
  it('matches Electric, Gas and Water everyday spending lines by name', () => {
    expect(isUtility({ name: 'Electric', kind: 'semi' })).toBe(true)
    expect(isUtility({ name: 'gas', kind: 'semi' })).toBe(true)
    expect(isUtility({ name: ' Water ', kind: 'semi' })).toBe(true)
  })

  it('leaves other lines alone', () => {
    expect(isUtility({ name: 'Fuel', kind: 'semi' })).toBe(false)
    expect(isUtility({ name: 'Groceries', kind: 'semi' })).toBe(false)
    expect(isUtility({ name: 'Gas station', kind: 'semi' })).toBe(false)
    // Only everyday spending gets the button, not a fixed bill or a bank that happens to share the name.
    expect(isUtility({ name: 'Water', kind: 'fixed' })).toBe(false)
    expect(isUtility({ name: 'Gas', kind: 'bank' })).toBe(false)
  })
})

describe('parseAmount', () => {
  it('reads plain and formatted amounts, rounded to cents', () => {
    expect(parseAmount('84.12')).toBe(84.12)
    expect(parseAmount('$1,084.50')).toBe(1084.5)
    expect(parseAmount('45')).toBe(45)
    expect(parseAmount('45.')).toBe(45)
    expect(parseAmount('.5')).toBe(0.5)
    expect(parseAmount('12.345')).toBe(12.35)
  })

  it('takes a minus amount, to take some back', () => {
    expect(parseAmount('-10')).toBe(-10)
  })

  it('rejects empty, zero and malformed input', () => {
    for (const bad of ['', ' ', '0', '0.00', '-', '.', '1.2.3', '12-3', 'abc']) expect(parseAmount(bad)).toBeNull()
  })
})

describe('utilityLogTxn', () => {
  it('saves a spending line named after the utility, in its category', () => {
    const t = utilityLogTxn({ id: 'cat-electric', name: 'Electric' }, 84.12, '2027-01-15')
    expect(t).toMatchObject({
      date: '2027-01-15',
      amount: 84.12,
      description: 'Electric bill',
      kind: 'expense',
      categoryId: 'cat-electric',
      source: 'manual',
    })
    expect(t.id).toBeTruthy()
    expect(utilityLogTxn({ id: 'x', name: 'Gas' }, 1, '2027-01-15').id).not.toBe(t.id)
  })
})
