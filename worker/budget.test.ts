import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { budgetApi } from './budget'
import { caller, testDb } from './testDb'

let close: () => Promise<void>
let call: ReturnType<typeof caller>

beforeAll(async () => {
  const t = await testDb()
  close = t.close
  call = caller(budgetApi, t.db)
})
afterAll(() => close())

const setup = {
  version: 1,
  settings: { startMonth: '2027-01', members: ['Will', 'Ann'] },
  categories: [
    { id: 'gro', name: 'Groceries', kind: 'semi', amount: 600 },
    { id: 'gen', name: 'General', kind: 'bank', isDefault: true },
    { id: 'pay', name: 'Paycheck', kind: 'income' },
  ],
  accounts: [{ id: 'chk', name: 'Checking', kind: 'cash' }],
  rules: [{ pattern: 'kroger', kind: 'expense', categoryId: 'gro' }],
  closes: [{ month: '2027-01', closedAt: '2027-02-01T00:00:00.000Z', balances: { chk: 1234.56 }, cardsOwed: 10 }],
  txns: [{ id: 't1', date: '2027-01-05', amount: 45.1, description: 'Kroger', kind: 'expense', categoryId: 'gro', source: 'manual' }],
}
const month = async (m: string) => ((await call('GET', `/txns?month=${m}`)).body as unknown as { txns: { id: string; amount: number; categoryId?: string }[] }).txns

describe('budget api', () => {
  it('a backup restored and downloaded again is the same', async () => {
    expect((await call('GET', '')).body.ready).toBe(false)
    expect((await call('POST', '/restore', { data: setup })).status).toBe(200)
    const back = (await call('GET', '/export')).body as unknown as typeof setup
    expect(back.settings).toEqual(setup.settings)
    expect(back.txns).toEqual(setup.txns)
    expect(back.closes).toEqual(setup.closes)
    expect(back.categories.map((c) => c.name)).toEqual(['Groceries', 'General', 'Paycheck'])
  })

  it('only fills an empty budget when asked to', async () => {
    expect((await call('POST', '/restore', { onlyIfEmpty: true, data: { ...setup, txns: [] } })).body.skipped).toBe(true)
    expect(await month('2027-01')).toHaveLength(1)
  })

  it('adding the same transaction twice keeps one', async () => {
    const t = { id: 't2', date: '2027-01-09', amount: 12.34, description: 'Gas', kind: 'expense' }
    for (let i = 0; i < 2; i++) expect((await call('POST', '/txns', { txns: [t] })).status).toBe(200)
    expect((await month('2027-01')).filter((x) => x.id === 't2')).toHaveLength(1)
  })

  it('changes and deletes a transaction', async () => {
    await call('PATCH', '/txns/t2', { patch: { amount: 15, categoryId: 'gro', date: '2027-02-01' } })
    expect(await month('2027-02')).toEqual([expect.objectContaining({ id: 't2', amount: 15, categoryId: 'gro' })])
    await call('POST', '/txns/delete', { ids: ['t2'] })
    expect(await month('2027-02')).toEqual([])
    expect((await call('PATCH', '/txns/t2', { patch: { amount: 1 } })).status).toBe(404)
  })

  it('refuses what it cannot store', async () => {
    expect((await call('POST', '/txns', { txns: [{ id: 'x', date: 'soon', amount: 1, kind: 'expense' }] })).body.error).toBe('date must be YYYY-MM-DD')
    expect((await call('POST', '/txns', { txns: [{ id: 'x', date: '2027-01-01', amount: 'ten', kind: 'expense' }] })).status).toBe(400)
    expect((await call('PUT', '/categories/new', { name: '', kind: 'semi' })).body.error).toBe('name is required')
    expect((await call('POST', '/restore', { data: { version: 9 } })).body.error).toBe('Not a budget backup')
  })
})
