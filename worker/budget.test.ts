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

/** Its own small budget, so the tests above don't get in the way. */
describe('moving money, searching, splitting and ordering', () => {
  const t = (id: string, date: string, amount: number, description: string, more: object = {}) => ({ id, date, amount, description, kind: 'expense', source: 'manual', ...more })
  const books = {
    ...setup,
    closes: [],
    categories: [
      { id: 'gro', name: 'Groceries', kind: 'semi', amount: 600 },
      { id: 'gen', name: 'General', kind: 'bank', isDefault: true },
      { id: 'vac', name: 'Vacation', kind: 'bank' },
      { id: 'trip', name: 'Big trip', kind: 'goal', target: 1200 },
      { id: 'pay', name: 'Paycheck', kind: 'income' },
    ],
    txns: [
      t('a1', '2026-12-30', 84.37, 'Corner Market', { categoryId: 'gro', who: 'Will' }),
      t('a2', '2027-01-04', 84, 'Corner Market', { categoryId: 'gro', who: 'Ann' }),
      t('a3', '2027-01-05', 120, 'COSTCO WHSE', {}),
      t('a4', '2027-01-06', -20, '100% Cotton_Shop', { categoryId: 'gen' }),
      t('a5', '2027-01-15', 2500, 'Employer', { kind: 'income', categoryId: 'pay' }),
    ],
    moves: [{ id: 'm0', date: '2027-01-02', amount: 50, from: 'gen', to: 'vac', note: 'For the cabin', who: 'Ann' }],
  }
  type Move = (typeof books.moves)[number]
  const load = async () => (await call('GET', '')).body as unknown as { moves: Move[]; categories: { id: string }[]; version: number }
  const find = async (query: string) => {
    const r = (await call('GET', `/search?${query}`)).body as unknown as { txns: { id: string }[]; months: { month: string; count: number; spent: number; income: number }[] }
    return { ids: r.txns.map((x) => x.id), months: r.months }
  }
  beforeAll(async () => {
    expect((await call('POST', '/restore', { data: books })).status).toBe(200)
  })

  it('money moved between banks is saved once, changed, deleted and brought back', async () => {
    const move = { id: 'm1', date: '2027-01-20', amount: 200.55, from: 'gen', to: 'trip' }
    for (let i = 0; i < 2; i++) expect((await call('POST', '/moves', move)).status).toBe(200)
    expect((await load()).moves).toEqual([books.moves[0], move])
    expect((await call('PATCH', '/moves/m1', { amount: 150, to: 'vac', note: 'Less' })).status).toBe(200)
    expect((await load()).moves[1]).toEqual({ ...move, amount: 150, to: 'vac', note: 'Less' })
    await call('POST', '/moves/delete', { ids: ['m1'] })
    expect((await load()).moves).toEqual(books.moves)
    expect((await call('PATCH', '/moves/m1', { amount: 1 })).status).toBe(404)
    for (let i = 0; i < 2; i++) expect((await call('POST', '/moves/restore', { ids: ['m1'] })).status).toBe(200)
    expect((await load()).moves).toHaveLength(2)
    await call('POST', '/moves/delete', { ids: ['m1'] })
  })

  it('money only moves between two different banks or goals, and more than nothing', async () => {
    const ok = { id: 'm2', date: '2027-01-20', amount: 10, from: 'gen', to: 'vac' }
    for (const wrong of [{ to: 'gen' }, { to: 'gro' }, { from: 'nope' }, { amount: 0 }, { amount: -5 }, { amount: 'ten' }, { date: 'soon' }])
      expect((await call('POST', '/moves', { ...ok, ...wrong })).status, JSON.stringify(wrong)).toBe(400)
    expect((await load()).moves).toEqual(books.moves)
  })

  it('a backup has the money that was moved, and one from before that still restores', async () => {
    const back = (await call('GET', '/export')).body as unknown as typeof books
    expect(back.moves).toEqual(books.moves)
    const { moves: _, ...old } = books
    expect((await call('POST', '/restore', { data: old })).status).toBe(200)
    expect((await load()).moves).toEqual([])
    expect((await call('POST', '/restore', { data: back })).status).toBe(200)
    expect((await load()).moves).toEqual(books.moves)
  })

  it('finds transactions from every month by what they say, newest first, with what they come to', async () => {
    expect(await find('q=corner+MARKET')).toEqual({
      ids: ['a2', 'a1'],
      months: [
        { month: '2027-01', count: 1, spent: 84, income: 0 },
        { month: '2026-12', count: 1, spent: 84.37, income: 0 },
      ],
    })
    // Also by category and by who, in any order.
    expect((await find('q=groceries+ann')).ids).toEqual(['a2'])
    // What means something special in a database search is just text here.
    expect((await find('q=100%25')).ids).toEqual(['a4'])
    expect((await find('q=n_s')).ids).toEqual(['a4'])
    expect((await find('q=%25')).ids).toEqual(['a4'])
    expect((await find(`q=${'very-long-word'.repeat(12)}`)).ids).toEqual([])
  })

  it('finds an amount: 84.37 is exact, 84 is 84 dollars and any cents', async () => {
    expect((await find('q=84.37')).ids).toEqual(['a1'])
    expect((await find('q=$84')).ids).toEqual(['a2', 'a1'])
    expect((await find('q=20')).ids).toEqual(['a4'])
    expect((await find('q=2,500')).ids).toEqual(['a5'])
  })

  it('chooses by category, time and person', async () => {
    expect((await find('category=none')).ids).toEqual(['a3'])
    expect((await find('category=expense&when=2027-01')).ids).toEqual(['a4', 'a3', 'a2'])
    expect((await find('category=income')).months).toEqual([{ month: '2027-01', count: 1, spent: 0, income: 2500 }])
    expect((await find('category=gro&when=2026')).ids).toEqual(['a1'])
    expect((await find('who=Will')).ids).toEqual(['a1'])
    expect((await call('GET', '/search?when=lately')).status).toBe(400)
  })

  it('tells Search the categories, and the newest transactions that fit with how many there are', async () => {
    const at = async (q: string) => (await call('GET', `/find?q=${q}`)).body as unknown as { categories: { id: string; name: string; kind: string; archived: boolean }[]; txns: { id: string }[]; count: number }
    const nothing = await at('')
    expect(nothing.categories).toHaveLength(books.categories.length)
    expect(nothing.categories.find((c) => c.id === 'vac')).toEqual({ id: 'vac', name: 'Vacation', kind: 'bank', archived: false })
    expect([nothing.txns, nothing.count]).toEqual([[], 0])
    const market = await at('corner')
    expect([market.txns.map((t) => t.id), market.count]).toEqual([['a2', 'a1'], 2])
    // More than it shows: the newest six, and how many in all.
    const more = Array.from({ length: 9 }, (_, i) => ({ id: `f${i}`, date: `2027-02-0${i + 1}`, amount: 5, description: 'Ferry', kind: 'expense', source: 'manual' }))
    await call('POST', '/txns', { txns: more })
    const ferry = await at('ferry')
    expect([ferry.txns.map((t) => t.id), ferry.count]).toEqual([['f8', 'f7', 'f6', 'f5', 'f4', 'f3'], 9])
    await call('POST', '/txns/delete', { ids: more.map((t) => t.id) })
    expect((await at('ferry')).count).toBe(0)
  })

  it('finishes what is being typed with what was typed before, and the category it had last', async () => {
    await call('POST', '/txns', {
      txns: [
        t('n1', '2027-02-01', 9, 'Farmers market', { categoryId: 'gro' }),
        t('n2', '2027-02-02', 9, 'corner market', { categoryId: 'vac' }),
        t('n3', '2027-02-03', 9, 'Marketing course', {}),
        t('n4', '2027-02-04', 9, 'Expense', {}),
      ],
    })
    const names = async (q: string) => (await call('GET', `/names?${q}`)).body.names
    // What starts with it comes first, then what was bought most.
    expect(await names('q=MARKET')).toEqual([
      { name: 'Marketing course', categoryId: null },
      { name: 'corner market', categoryId: 'vac' },
      { name: 'Farmers market', categoryId: 'gro' },
    ])
    expect(await names('q=empl&kind=income')).toEqual([{ name: 'Employer', categoryId: 'pay' }])
    expect(await names('q=empl')).toEqual([])
    expect(await names('q=expense')).toEqual([])
    expect(await names('q=%20')).toEqual([])
    await call('POST', '/txns/delete', { ids: ['n1', 'n2', 'n3', 'n4'] })
    expect(await names('q=market')).toEqual([{ name: 'Corner Market', categoryId: 'gro' }])
  })

  it('puts several in one category at once, or in none again', async () => {
    const category = async (id: string) => ((await call('GET', '/txns?month=2027-01')).body as unknown as { txns: { id: string; categoryId?: string }[] }).txns.find((x) => x.id === id)?.categoryId
    for (let i = 0; i < 2; i++) expect((await call('POST', '/txns/category', { ids: ['a3', 'a4'], categoryId: 'vac' })).status).toBe(200)
    expect([await category('a3'), await category('a4')]).toEqual(['vac', 'vac'])
    expect((await call('POST', '/txns/category', { ids: ['a3'], categoryId: 'nope' })).status).toBe(400)
    expect((await call('POST', '/txns/category', { categoryId: 'vac' })).status).toBe(400)
    await call('POST', '/txns/category', { ids: ['a3'], categoryId: null })
    await call('POST', '/txns/category', { ids: ['a4'], categoryId: 'gen' })
    expect([await category('a3'), await category('a4')]).toEqual([undefined, 'gen'])
  })

  it('lists the last imports, each as a whole, until it is taken back', async () => {
    const imports = async () => (await call('GET', '/imports')).body.imports as unknown as { id: string; ids: string[]; first: string; last: string; spent: number; income: number }[]
    expect(await imports()).toEqual([])
    const line = (id: string, date: string, amount: number, more: object = {}) => t(id, date, amount, 'From the bank', { source: 'import', batchId: 'file-1', ...more })
    await call('POST', '/txns', { txns: [line('i1', '2027-03-01', 20), line('i2', '2027-03-04', 30.5), line('i3', '2027-03-02', 100, { kind: 'income' })] })
    // A receipt is one purchase, also when it's split.
    await call('POST', '/txns', { txns: [line('r1', '2027-03-01', 5, { batchId: 'receipt' }), line('s1', '2027-03-01', 5, { batchId: 'split-x' }), line('s2', '2027-03-01', 5, { batchId: 'split-x' })] })
    const [one, ...others] = await imports()
    expect(others).toEqual([])
    expect(one).toMatchObject({ id: 'file-1', first: '2027-03-01', last: '2027-03-04', spent: 50.5, income: 100 })
    expect([...one.ids].sort()).toEqual(['i1', 'i2', 'i3'])
    await call('POST', '/txns/delete', { ids: one.ids })
    expect(await imports()).toEqual([])
    await call('POST', '/txns/restore', { ids: one.ids })
    expect(await imports()).toHaveLength(1)
    await call('POST', '/txns/delete', { ids: [...one.ids, 'r1', 's1', 's2'] })
  })

  it('gives as many as asked for, and counts all of them', async () => {
    const r = await find('limit=2')
    expect(r.ids).toEqual(['a5', 'a4'])
    expect(r.months.map((m) => m.count)).toEqual([4, 1])
  })

  it('splits a transaction in one go, also when it is sent twice', async () => {
    const part = t('a3b', '2027-01-05', 30, 'COSTCO WHSE', { categoryId: 'vac', batchId: 'split-1' })
    for (let i = 0; i < 2; i++) expect((await call('PATCH', '/txns/a3', { patch: { amount: 90, categoryId: 'gro', batchId: 'split-1' }, add: [part] })).status).toBe(200)
    expect((await month('2027-01')).filter((x) => x.id.startsWith('a3'))).toEqual([t('a3', '2027-01-05', 90, 'COSTCO WHSE', { categoryId: 'gro', batchId: 'split-1' }), part])
    // A part that can't be saved leaves everything as it was.
    expect((await call('PATCH', '/txns/a3', { patch: { amount: 1 }, add: [{ ...part, id: 'a3c', amount: 'x' }] })).status).toBe(400)
    expect((await month('2027-01')).find((x) => x.id === 'a3')!.amount).toBe(90)
  })

  it('changes a split purchase as a whole, also when it is sent twice', async () => {
    const batchId = 'split-whole'
    const part = (id: string, amount: number, categoryId: string, more: object = {}) => t(id, '2027-04-02', amount, 'TARGET', { categoryId, batchId, ...more })
    const parts = async () => ((await call('GET', `/txns?batch=${batchId}`)).body as unknown as { txns: unknown[] }).txns
    // They come back in the order they were typed.
    await call('POST', '/txns', { txns: [part('w9', 50, 'gro'), part('w1', 20, 'vac'), part('w5', 10, 'gen')] })
    expect(await parts()).toEqual([part('w9', 50, 'gro'), part('w1', 20, 'vac'), part('w5', 10, 'gen')])
    // One amount changes, one part goes and another comes.
    const next = { txns: [part('w9', 45, 'gro'), part('w1', 20, 'vac'), part('w7', 15, 'trip')], remove: ['w5'] }
    for (let i = 0; i < 2; i++) expect((await call('PUT', '/txns', next)).status).toBe(200)
    expect(await parts()).toEqual(next.txns)
    // The other person deleted one part just before: it's there again, or the total would be wrong.
    await call('POST', '/txns/delete', { ids: ['w1'] })
    await call('PUT', '/txns', next)
    expect(await parts()).toHaveLength(3)
    // Something that can't be saved leaves everything as it was.
    expect((await call('PUT', '/txns', { txns: [part('w9', 1, 'gro'), { ...part('w1', 1, 'vac'), date: 'soon' }], remove: ['w7'] })).status).toBe(400)
    expect(await parts()).toEqual(next.txns)
    // One purchase in one category again.
    const whole = { ...part('w9', 80, 'gro'), batchId: undefined }
    for (let i = 0; i < 2; i++) expect((await call('PUT', '/txns', { txns: [whole], remove: ['w1', 'w7'] })).status).toBe(200)
    expect(await parts()).toEqual([])
    expect(await month('2027-04')).toEqual([t('w9', '2027-04-02', 80, 'TARGET', { categoryId: 'gro' })])
    // Once it's deleted there's nothing left to change.
    await call('POST', '/txns/delete', { ids: ['w9'] })
    expect((await call('PUT', '/txns', next)).status).toBe(404)
    expect(await month('2027-04')).toEqual([])
    expect((await call('PUT', '/txns', { txns: [] })).status).toBe(400)
  })

  it('lines of one import stay in the order of the file', async () => {
    const line = (id: string, amount: number) => t(id, '2027-04-09', amount, 'From the bank', { source: 'import', batchId: 'file-2' })
    const lines = [line('z1', 3), line('b1', 2), line('m1', 1)]
    await call('POST', '/txns', { txns: lines })
    expect(await month('2027-04')).toEqual(lines)
  })

  it('keeps your own order of categories, also when one is changed later', async () => {
    const ids = async () => (await load()).categories.map((c) => c.id)
    expect((await call('PUT', '/categories/order', { ids: ['pay', 'trip', 'vac', 'gen', 'gro'] })).status).toBe(200)
    expect(await ids()).toEqual(['pay', 'trip', 'vac', 'gen', 'gro'])
    await call('PUT', '/categories', { categories: [{ ...books.categories[2], name: 'Holidays' }, { id: 'new', name: 'New', kind: 'bank' }] })
    expect(await ids()).toEqual(['pay', 'trip', 'vac', 'gen', 'gro', 'new'])
    expect((await call('PUT', '/categories/order', { ids: [] })).status).toBe(400)
  })
})
