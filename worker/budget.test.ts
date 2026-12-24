import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { budgetApi } from './budget'
import { houseApi } from './house'
import { caller, testDb } from './testDb'

let close: () => Promise<void>
let call: ReturnType<typeof caller>
let house: ReturnType<typeof caller>

beforeAll(async () => {
  const t = await testDb()
  close = t.close
  call = caller(budgetApi, t.db)
  house = caller(houseApi, t.db)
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

  it('a deleted transaction is out of every figure, and comes back as it was', async () => {
    const t = { id: 't3', date: '2027-03-01', amount: 80, description: 'Shoes', kind: 'expense', categoryId: 'gro', source: 'manual', who: 'Ann' }
    await call('POST', '/txns', { txns: [t] })
    const march = async () => ((await call('GET', '')).body as unknown as { totals: { month: string }[] }).totals.filter((x) => x.month === '2027-03')
    const counted = await march()
    await call('POST', '/txns/delete', { ids: ['t3'] })
    expect([await month('2027-03'), await march()]).toEqual([[], []])
    expect(((await call('GET', '/export')).body as unknown as typeof setup).txns.map((x) => x.id)).not.toContain('t3')
    for (let i = 0; i < 2; i++) expect((await call('POST', '/txns/restore', { ids: ['t3'] })).status).toBe(200)
    expect([await month('2027-03'), await march()]).toEqual([[t], counted])
    await call('POST', '/txns/delete', { ids: ['t3'] })
  })

  it('keeps what a category had in earlier months, to the cent', async () => {
    const gro = { ...setup.categories[0], amount: 650.55, past: [{ until: '2027-02', archived: true }, { until: '2027-06', amount: 600.1, sharePct: 12.5, isDefault: true, startMonth: '2027-01' }] }
    expect((await call('PUT', '/categories', { categories: [gro] })).status).toBe(200)
    const cats = async () => ((await call('GET', '')).body as unknown as { categories: { id: string }[] }).categories
    expect((await cats())[0]).toEqual({ ...gro, archived: false })
    expect((await call('PUT', '/categories', { categories: [{ ...gro, past: [{ until: 'spring', amount: 1 }] }] })).status).toBe(400)
    expect((await call('PUT', '/categories', { categories: [{ ...gro, past: [{ until: '2027-02', amount: 'lots' }] }] })).status).toBe(400)
    // Without `past` (an old browser), nothing is left of it.
    await call('PUT', '/categories/gro', setup.categories[0])
    expect((await cats())[0]).toEqual({ ...setup.categories[0], archived: false })
  })

  it('saves several categories at once: all or none, new ones last, one default bank', async () => {
    const [, gen] = setup.categories
    const fun = { id: 'fun', name: 'Fun', kind: 'bank', isDefault: true }
    expect((await call('PUT', '/categories', { categories: [{ ...gen, name: 'Changed' }, { id: 'bad', name: '', kind: 'bank' }] })).status).toBe(400)
    expect((await call('PUT', '/categories', { categories: [{ ...gen, isDefault: false }, fun] })).status).toBe(200)
    const cats = ((await call('GET', '')).body as unknown as { categories: { name: string; isDefault?: boolean }[] }).categories
    expect(cats.map((c) => [c.name, !!c.isDefault])).toEqual([['Groceries', false], ['General', false], ['Paycheck', false], ['Fun', true]])
    expect((await call('PUT', '/categories', { categories: [] })).status).toBe(400)
  })

  it('says who is signed in', async () => {
    expect((await call('GET', '')).body.me).toEqual({ email: 'will@example.com', name: '' })
  })

  it('restoring a backup keeps what House linked to purchases that are in it', async () => {
    await house('POST', '/items', { id: 'mixer', name: 'Mixer', budget_txn_id: 't1' })
    await house('POST', '/items', { id: 'lamp', name: 'Lamp', budget_txn_id: 't3' })
    const version = async () => Number((await house('GET', '/version')).body.version)
    const before = await version()
    expect((await call('POST', '/restore', { data: setup })).status).toBe(200)
    const items = ((await house('GET', '')).body as unknown as { items: { id: string; budget_txn_id: string | null }[] }).items
    expect(Object.fromEntries(items.map((i) => [i.id, i.budget_txn_id]))).toEqual({ mixer: 't1', lamp: null })
    expect(await version()).toBeGreaterThan(before)
  })

  it('refuses what it cannot store', async () => {
    expect((await call('POST', '/txns', { txns: [{ id: 'x', date: 'soon', amount: 1, kind: 'expense' }] })).body.error).toBe('date must be YYYY-MM-DD')
    expect((await call('POST', '/txns', { txns: [{ id: 'x', date: '2027-01-01', amount: 'ten', kind: 'expense' }] })).status).toBe(400)
    expect((await call('PUT', '/categories/new', { name: '', kind: 'semi' })).body.error).toBe('name is required')
    expect((await call('POST', '/restore', { data: { version: 9 } })).body.error).toBe('Not a budget backup')
  })
})
