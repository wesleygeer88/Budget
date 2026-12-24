import { describe, expect, it } from 'vitest'
import { toCsv } from './csv'
import type { Txn } from './model'
import { findDuplicates } from './rules'
import { divide, toParts, wholePurchases } from './split'

const parts = (...amounts: string[]) => amounts.map((amount) => ({ categoryId: '', amount }))

describe('dividing a purchase over categories', () => {
  it('the last line gets what is left, to the cent', () => {
    expect(divide(parts('90', ''), 120)).toEqual({ amounts: [90, 30], left: 0, ok: true })
    expect(divide(parts('33.33', '33.33', ''), 100)).toEqual({ amounts: [33.33, 33.33, 33.34], left: 0, ok: true })
    // Taking part of it back works the same way.
    expect(divide(parts('-10', ''), -25)).toEqual({ amounts: [-10, -15], left: 0, ok: true })
  })
  it('waits for the other amounts', () => {
    expect(divide(parts('', ''), 120)).toEqual({ amounts: [undefined, undefined], left: 120, ok: false })
    expect(divide(parts('90', '', ''), 120)).toEqual({ amounts: [90, undefined, undefined], left: 30, ok: false })
    expect(divide(parts('90', ''), null).ok).toBe(false)
  })
  it('says how much is too much or still missing', () => {
    expect(divide(parts('90', '45.50'), 120)).toMatchObject({ left: -15.5, ok: false })
    expect(divide(parts('90', '20'), 120)).toMatchObject({ left: 10, ok: false })
    expect(divide(parts('150', ''), 120)).toMatchObject({ amounts: [150, undefined], left: -30, ok: false })
    expect(divide(parts('120', ''), 120)).toMatchObject({ left: 0, ok: false })
  })
  it('a typed line may be a discount', () => {
    expect(divide(parts('130', '-10'), 120)).toEqual({ amounts: [130, -10], left: 0, ok: true })
  })
})

describe('changing a purchase that is split already', () => {
  const part = (id: string, amount: number, categoryId?: string): Txn => ({ id, date: '2027-03-04', amount, description: 'Costco', kind: 'expense', source: 'manual', batchId: 'split-a', categoryId })
  it('the last line gets what is left again', () => {
    expect(toParts([part('1', 90, 'g'), part('2', 30)], 120)).toEqual([{ id: '1', categoryId: 'g', amount: '90' }, { id: '2', categoryId: '', amount: '' }])
  })
  it('unless that is not what it is, like a discount', () => {
    expect(toParts([part('1', 130), part('2', -10)], 120).map((p) => p.amount)).toEqual(['130', '-10'])
  })
})

describe('split purchases on a bank statement', () => {
  const t = (id: string, amount: number, batchId?: string): Txn => ({ id, date: '2027-03-04', amount, description: 'COSTCO WHSE #0123', kind: 'expense', source: 'import', batchId })
  it('are put back together, and only those', () => {
    const list = [t('1', 90.1, 'split-a'), t('2', 29.9, 'split-a'), t('3', 5, 'an-import'), t('4', 6, 'an-import')]
    expect(wholePurchases(list).map((x) => x.amount)).toEqual([120])
  })
  it('are recognized as already there', () => {
    const line = { date: '2027-03-04', amount: 120, description: 'Costco Whse 0123' }
    expect(findDuplicates([t('1', 90, 'split-a'), t('2', 30, 'split-a')], [line]).has(line)).toBe(true)
    expect(findDuplicates([t('1', 90, 'one-import'), t('2', 30, 'one-import')], [line]).has(line)).toBe(false)
  })
})

describe('the file for a spreadsheet', () => {
  it('has one line per transaction, and never a formula', () => {
    const txns: Txn[] = [
      { id: '1', date: '2027-03-04', amount: 12.5, description: 'Smith, Jones & "Co"', kind: 'expense', categoryId: 'g', who: 'Will', source: 'manual' },
      { id: '2', date: '2027-03-05', amount: -3, description: '=1+1', kind: 'expense', source: 'manual' },
      { id: '3', date: '2027-03-06', amount: 2000, description: 'Pay', kind: 'income', source: 'manual' },
    ]
    expect(toCsv(txns, [{ id: 'g', name: 'Groceries', kind: 'semi' }]).split('\r\n')).toEqual([
      '\uFEFFDate,What,Amount,Spent or income,Category,Who',
      '2027-03-04,"Smith, Jones & ""Co""",12.50,Spent,Groceries,Will',
      "2027-03-05,'=1+1,-3.00,Spent,,",
      '2027-03-06,Pay,2000.00,Income,,',
      '',
    ])
  })
})
