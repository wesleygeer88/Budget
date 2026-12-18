import { describe, expect, it } from 'vitest'
import { splitTotal } from './receipt'

describe('splitTotal', () => {
  it('keeps one category whole', () => {
    expect(splitTotal(10.6, [{ amount: 4, categoryId: 'food' }, { amount: 6, categoryId: 'food' }], 'x')).toEqual([{ categoryId: 'food', amount: 10.6 }])
  })

  it('spreads tax by share and adds up exactly', () => {
    const parts = splitTotal(33.33, [
      { amount: 10, categoryId: 'food' },
      { amount: 10, categoryId: 'home' },
      { amount: 10, categoryId: 'kids' },
    ], 'x')
    expect(parts.reduce((a, p) => a + Math.round(p.amount * 100), 0)).toBe(3333)
    expect(parts.map((p) => p.amount).sort()).toEqual([11.11, 11.11, 11.11])
  })

  it('puts items with no category in the fallback', () => {
    const parts = splitTotal(21, [{ amount: 10, categoryId: null }, { amount: 10, categoryId: 'home' }], 'food')
    expect(parts).toHaveLength(2)
    expect(parts.find((p) => p.categoryId === 'food')?.amount).toBe(10.5)
  })

  it('gives up on odd receipts rather than guessing', () => {
    expect(splitTotal(-5, [{ amount: 3, categoryId: 'a' }, { amount: 2, categoryId: 'b' }], 'a')).toEqual([{ categoryId: 'a', amount: -5 }])
  })
})
