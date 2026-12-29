import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { askApi, parseQuestion } from './ask'
import { CHANGE_TOOLS, type Change, type Op, type Proposal } from './askChange'
import { onClock, READ_TOOLS, SECTIONS } from './askRead'
import { budgetApi } from './budget'
import { houseApi } from './house'
import type { Json, ModuleApi } from './http'
import { routinesApi } from './routines'
import { tasksApi } from './tasks'
import { caller, testDb } from './testDb'

/** A stand-in for Claude: it asks for the tools it's told to, then answers. What it was sent is kept. */
interface Sent {
  system: { text: string }[]
  tools: { name: string }[]
  messages: { role: string; content: string | { type: string; content?: string; is_error?: boolean }[] }[]
}
let sent: Sent[] = []
let answers: Json[] = []
const message = (content: Json[], stop_reason: string) => ({ id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-6', content, stop_reason, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } })
const says = (text: string) => message([{ type: 'text', text }], 'end_turn')
const looksUp = (...uses: [string, Json][]) => message(uses.map(([name, input], i) => ({ type: 'tool_use', id: `tu_${i}`, name, input })), 'tool_use')

let db: D1Database
let close: () => Promise<void>
const will = 'will@example.com'
const now = '2027-02-10T20:30'

beforeAll(async () => {
  const t = await testDb()
  db = t.db
  close = t.close
  const to = (api: ModuleApi) => caller(api, db, will)
  const ok = async (r: Promise<{ status: number; body: Json }>) => {
    const x = await r
    expect(x.status, JSON.stringify(x.body)).toBe(200)
  }
  await ok(
    to(budgetApi)('POST', '/restore', {
      data: {
        version: 1,
        settings: { startMonth: '2027-01', members: ['Will'] },
        categories: [
          { id: 'rent', name: 'Rent', kind: 'fixed', amount: 1000 },
          { id: 'gro', name: 'Groceries', kind: 'semi', amount: 600 },
          { id: 'trip', name: 'Travel', kind: 'bank', sharePct: 100, isDefault: true, openingBalance: 50 },
          { id: 'pay', name: 'Paycheck', kind: 'income' },
        ],
        accounts: [],
        txns: [
          { id: 'a', date: '2027-01-05', amount: 2000, description: 'Paycheck', kind: 'income', categoryId: 'pay', source: 'manual' },
          { id: 'b', date: '2027-02-03', amount: 84.37, description: 'Corner Market', kind: 'expense', categoryId: 'gro', who: 'Will', source: 'manual' },
          { id: 'c', date: '2027-01-20', amount: 15.5, description: 'Corner Market', kind: 'expense', categoryId: 'gro', source: 'manual' },
          { id: 'd', date: '2027-02-04', amount: 9, description: 'Mystery shop', kind: 'expense', source: 'manual' },
        ],
        closes: [],
        rules: [],
      },
    }),
  )
  const tasks = to(tasksApi)
  await ok(tasks('POST', '/projects', { id: 'home', name: 'Home', position: 1 }))
  await ok(tasks('POST', '/items', { id: 't1', content: 'Fix the gate', project_id: 'home', due_date: '2027-02-08', priority: 1 }))
  await ok(tasks('POST', '/items', { id: 't2', content: 'Call the bank', due_date: '2027-02-10' }))
  await ok(tasks('POST', '/items', { id: 't3', content: 'Someday' }))
  await ok(tasks('POST', '/items', { id: 't4', content: 'Taxes' }))
  await ok(tasks('POST', '/items/t4/complete', { completion_id: 'c4' }))
  // Finished at 9 in the evening on the 9th in New York, when it was the 10th in UTC.
  await db.prepare("UPDATE task_completions SET completed_at = '2027-02-10T02:00:00.000Z' WHERE id = 'c4'").run()
  await ok(to(routinesApi)('POST', '/routines', { id: 'r1', name: 'Evening', days_mask: 127, start_time: '20:00', steps: [{ id: 's1', name: 'Dishes', duration_sec: 600, position: 1 }] }))
  await ok(to(houseApi)('POST', '/places', { id: 'gar', name: 'Garage', kind: 'room' }))
  await ok(to(houseApi)('POST', '/items', { id: 'drill', name: 'Drill', place_id: 'gar' }))
})
afterAll(() => close())
beforeEach(() => {
  sent = []
  answers = []
  vi.stubGlobal('fetch', async (_url: unknown, init: RequestInit) => {
    sent.push(JSON.parse(init.body as string) as Sent)
    const a = answers.shift()!
    return new Response(JSON.stringify(a), { status: (a.status as number) ?? 200, headers: { 'content-type': 'application/json' } })
  })
})
afterEach(() => void vi.unstubAllGlobals())

async function ask(body: Json, key: string | undefined = 'made-up-key') {
  const r = await askApi(new Request('https://app/api/ask', { method: 'POST', body: JSON.stringify({ now, zone: 'America/New_York', page: '/budget', ...body }) }), db, will, '', { ANTHROPIC_API_KEY: key })
  return { status: r.status, body: (await r.json()) as { reply?: string; error?: string; changes: Change[]; proposals: Proposal[] } }
}
/** What a tool gives back to Claude. */
async function lookUp(name: string, input: Json = {}) {
  sent = []
  answers = [looksUp([name, input]), says('ok')]
  await ask({ text: 'x' })
  return (sent[1].messages.at(-1)!.content as { content: string; is_error?: boolean }[])[0]
}

describe('ask claude', () => {
  it('looks things up, then answers', async () => {
    answers = [looksUp(['budget_month', { month: '2027-02' }], ['house', {}]), says('$515.63 is left.')]
    const r = await ask({ text: 'How much is left for groceries?' })
    expect(r).toEqual({ status: 200, body: { reply: '$515.63 is left.', changes: [], proposals: [] } })
    const [month, house] = sent[1].messages.at(-1)!.content as { content: string }[]
    expect(month.content).toContain('Groceries: budget $600.00, spent $84.37, left $515.63')
    // 2,000 came in in January; 1,000 rent and 600 groceries leave 400 for the bank, and 515.63 wasn't spent.
    expect(month.content).toContain('Income that pays for this month (came in the month before): $2,000.00')
    expect(month.content).toContain('Expenses that still need a category, not counted above: 1')
    expect(house.content).toContain('Drill | Garage')
    expect(sent[0].system[1].text).toContain('Wednesday, 2027-02-10 20:30')
    // What is cached never changes: no names, dates or data in it.
    expect(sent[0].system[0].text).not.toMatch(/will|2027/)
    expect(sent[0].tools.map((t) => t.name)).toEqual([...READ_TOOLS, ...CHANGE_TOOLS].map((t) => t.name))
  })

  it('finds transactions by words, category and days, with totals', async () => {
    const all = (await lookUp('budget_transactions', { words: 'corner market' })).content
    expect(all).toContain('2 transactions, together: spent $99.87')
    expect(all).toContain('2027-01: 1, spent $15.50')
    expect((await lookUp('budget_transactions', { category: 'groceries', from: '2027-02-01', to: '2027-02-28' })).content).toContain('1 transactions, together: spent $84.37')
    expect((await lookUp('budget_transactions', { category: 'none' })).content).toContain('Mystery shop | needs a category')
    expect(await lookUp('budget_transactions', { category: 'Boats' })).toMatchObject({ is_error: true, content: expect.stringContaining('Groceries') })
  })

  it('compares months', async () => {
    const t = (await lookUp('budget_spending_by_month', { from: '2027-01', to: '2027-02' })).content
    expect(t).toContain('Groceries | 15.50 | 84.37 | 99.87 | 49.94')
    expect(t).toContain('without a category | 15.50 | 93.37')
    expect(await lookUp('budget_spending_by_month', { from: '2027-02', to: 'march' })).toMatchObject({ is_error: true })
  })

  it('reads tasks with the filters of the app, and finished ones by the day they had', async () => {
    const all = (await lookUp('tasks_open')).content
    expect(all).toContain('3 open tasks')
    expect(all).toContain('Fix the gate | date 2027-02-08 (overdue) | in Home | p1')
    const due = (await lookUp('tasks_open', { filter: 'today | overdue' })).content
    expect(due).toContain('Call the bank')
    expect(due).not.toContain('Someday')
    expect(await lookUp('tasks_open', { filter: '#Nowhere' })).toMatchObject({ is_error: true, content: expect.stringContaining('no project') })
    expect((await lookUp('tasks_completed', { from: '2027-02-09', to: '2027-02-09' })).content).toContain('2027-02-09 21:00 | Taxes | Inbox | Will')
    expect((await lookUp('tasks_completed', { from: '2027-02-10', to: '2027-02-10' })).content).toContain('0 tasks finished')
  })

  it('knows where routines stand by the clock of the person', async () => {
    const t = (await lookUp('routines')).content
    expect(t).toContain('Evening [r1] (for everyone)')
    expect(t).toContain('Today: planned about now, not done yet')
    expect(t).toContain('Dishes [s1] (10 min')
  })

  it('looking things up changes nothing', async () => {
    const versions = async () => (await db.prepare('SELECT (SELECT v FROM budget_version) || (SELECT v FROM tasks_version) || (SELECT v FROM routines_version) || (SELECT v FROM house_version) AS v').first<{ v: string }>())!.v
    const before = await versions()
    for (const [name, input] of [['budget_month', { month: '2027-02' }], ['tasks_open', {}], ['routines', {}], ['house', {}], ['delete_everything', {}]] as [string, Json][]) await lookUp(name, input)
    expect(await versions()).toBe(before)
  })

  it('says what is wrong in plain words', async () => {
    expect(await ask({ text: 'Hi' }, '')).toMatchObject({ status: 503, body: { error: expect.stringContaining('ANTHROPIC_API_KEY') } })
    expect((await ask({ text: '  ' })).status).toBe(400)
    answers = [{ status: 401, type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }]
    expect(await ask({ text: 'Hi' })).toMatchObject({ status: 502, body: { error: expect.stringContaining('refused') } })
    answers = [{ status: 400, type: 'error', error: { type: 'invalid_request_error', message: 'Your credit balance is too low' } }]
    expect(await ask({ text: 'Hi' })).toMatchObject({ status: 502, body: { error: expect.stringContaining('credit has run out') } })
    answers = [message([], 'refusal')]
    expect((await ask({ text: 'Hi' })).body.reply).toContain("can't help")
    // A response that broke off is asked for once more.
    answers = [message([], 'schema_enforcement_failed'), says('Hello')]
    expect((await ask({ text: 'Hi' })).body.reply).toBe('Hello')
  })
})

describe('ask claude: changing things', () => {
  /** Everything there is, without what moves on by itself. */
  const all = async () => {
    const out: Json = {}
    for (const [name, api] of Object.entries(SECTIONS)) out[name] = JSON.parse(JSON.stringify((await caller(api, db, will)('GET', '')).body, (k, v) => (/^(version|updated_at|updated_by|deletions|deleted|created_at)$/.test(k) ? undefined : (v as unknown))))
    out.txns = (await caller(budgetApi, db, will)('GET', '/search?limit=1000')).body
    return out
  }
  const send = async (ops: Op[]) => {
    for (const { method, path, body } of ops) {
      const section = path.split('/')[1]
      const r = await caller(SECTIONS[section], db, will)(method, path.slice(section.length + 1), body)
      expect(r.status, `${method} ${path} ${JSON.stringify(r.body)}`).toBe(200)
    }
  }
  const use = async (name: string, input: Json) => {
    sent = []
    answers = [looksUp([name, input]), says('ok')]
    const { body } = await ask({ text: 'x' })
    return { ...body, told: (sent[1].messages.at(-1)!.content as { content: string; is_error?: boolean }[])[0] }
  }

  const DIRECT: [string, Json, string][] = [
    ['tasks_add', { tasks: [{ name: 'Buy seeds', due: 'every monday at 9am', project: 'home', labels: ['garden'], person: 'Will', priority: 2 }, { name: 'Dig', part_of: 't1' }] }, 'Added 2 tasks “Buy seeds (every monday at 9am)”, “Dig”'],
    ['tasks_change', { tasks: [{ id: 't1', name: 'Fix the back gate', due: 'tomorrow 5pm', project: 'Inbox', notes: 'Hinges' }, { id: 't3', due: '' }] }, 'Changed 2 tasks “Fix the gate (Tomorrow 5 PM)”, “Someday”'],
    ['tasks_complete', { ids: ['t1', 't2'] }, 'Checked off “Fix the gate”, “Call the bank”'],
    ['tasks_comment', { id: 't2', comment: 'Ask for Pat' }, 'Added a comment to “Call the bank”'],
    ['tasks_add_project', { name: 'Garden' }, 'Made the project “Garden”'],
    ['budget_add_transactions', { transactions: [{ date: '2027-02-10', amount: 50, description: 'Farm stand', category: 'groceries' }] }, 'Added $50.00 Farm stand (Today), Groceries'],
    ['budget_change_transactions', { transactions: [{ id: 'd', category: 'Groceries', amount: 9.5 }] }, '$9.00 Mystery shop is now $9.50, Groceries'],
    ['routines_add', { name: 'Morning', days: ['mon', 'fri'], time: '07:00', steps: [{ name: 'Stretch', minutes: 5 }] }, 'Made the routine “Morning” with 1 step'],
    ['routines_change', { id: 'r1', time: '21:00', add_steps: [{ name: 'Lock up' }], change_steps: [{ id: 's1', minutes: 15 }] }, 'Changed the routine “Evening”'],
    ['routines_mark_done', { id: 'r1', date: '2027-02-09' }, 'Marked “Evening” as done (Yesterday)'],
    ['house_save', { what: 'items', fields: { name: 'Saw', place_id: 'gar', category: 'Sharp things' } }, 'Added “Saw” to House'],
    ['house_save', { what: 'items', id: 'drill', fields: { place_id: 'shed', quantity: 2 } }, 'Moved “Drill” in House'],
    ['house_save', { what: 'facts', fields: { label: 'Furnace filter', value: '16x25x1', topic: 'filter' } }, 'Added “Furnace filter”: 16x25x1 to House'],
    ['house_save', { what: 'jobs', fields: { kind: 'repair', title: 'Fix the roof', budget: 300 } }, 'Added “Fix the roof” to House'],
  ]
  beforeAll(async () => {
    await caller(houseApi, db, will)('POST', '/places', { id: 'shed', name: 'Shed', kind: 'outside' })
  })
  for (const [name, input, text] of DIRECT)
    it(`${name}: ${text}; Undo puts everything back`, async () => {
      const before = await all()
      const r = await use(name, input)
      expect(r.told).not.toHaveProperty('is_error')
      expect(r.changes.map((c) => c.text)).toEqual([text])
      expect(r.proposals).toEqual([])
      expect(await all()).not.toEqual(before)
      await send(r.changes[0].undo)
      expect(await all()).toEqual(before)
    })

  const ASKED: [string, Json, string, string][] = [
    ['budget_move_money', { from: 'Travel', to: 'Rainy day', amount: 40 }, 'Move money', 'Move $40.00 from Travel to Rainy day'],
    ['budget_change_setup', { category: 'Groceries', amount: 650, from_month: '2027-03' }, 'Change Setup', 'Change “Groceries”: $600.00 to $650.00 a month, from March 2027'],
    ['delete', { what: 'task', ids: ['t1', 't3'] }, 'Delete', 'Delete “Fix the gate”, “Someday”'],
    ['delete', { what: 'project', ids: ['home'] }, 'Delete', 'Delete “Home with its open task”'],
    ['delete', { what: 'transaction', ids: ['b'] }, 'Delete', 'Delete “$84.37 Corner Market (Feb 3)”'],
    ['delete', { what: 'routine', ids: ['r1'] }, 'Delete', 'Delete “Evening”'],
    ['delete', { what: 'house_items', ids: ['drill'] }, 'Delete', 'Delete “Drill”'],
  ]
  for (const [name, input, button, text] of ASKED)
    it(`${text}: only after a press on the button, and Undo puts it back`, async () => {
      if (name === 'budget_move_money') await caller(budgetApi, db, will)('PUT', '/categories/rain', { name: 'Rainy day', kind: 'bank', sharePct: 0 })
      const before = await all()
      const r = await use(name, input)
      expect(r.told.content).toMatch(/^NOT DONE YET/)
      expect(r.changes).toEqual([])
      expect(r.proposals).toMatchObject([{ button, text }])
      expect(await all()).toEqual(before)
      await send(r.proposals[0].run)
      expect(await all()).not.toEqual(before)
      // A second press, or an answer that got lost, does nothing more.
      const after = await all()
      if (name !== 'delete') await send(r.proposals[0].run)
      expect(await all()).toEqual(after)
      await send(r.proposals[0].undo)
      expect(await all()).toEqual(before)
    })

  it('says what is left, and that the same amount was already there', async () => {
    const r = await use('budget_add_transactions', { transactions: [{ date: '2027-02-10', amount: 84.37, description: 'Corner Market', category: 'Groceries' }] })
    expect(r.told.content).toContain('Groceries: $431.26 left')
    expect(r.told.content).toContain('$84.37 was already there this month: 2027-02-03 Corner Market')
    const t = (await caller(budgetApi, db, will)('GET', '/search?q=84.37')).body as unknown as { txns: { date: string; who: string }[] }
    expect(t.txns.find((x) => x.date === '2027-02-10')).toMatchObject({ who: 'Will' })
    await send(r.changes[0].undo)
  })

  it('refuses what makes no sense, and changes nothing then', async () => {
    const before = await all()
    const WRONG: [string, Json, string][] = [
      ['tasks_add', { tasks: [{ name: 'X', project: 'Nowhere' }] }, 'no project called'],
      ['tasks_add', { tasks: [{ name: 'X', due: 'when it rains' }] }, "isn't a date"],
      ['tasks_change', { tasks: [{ id: 'nope', name: 'X' }] }, 'no open task'],
      // The second one is refused by the section itself: the first is taken back.
      ['tasks_add', { tasks: [{ name: 'Fine' }, { name: 'Not fine', priority: 9 }] }, 'nothing was changed: priority'],
      ['budget_add_transactions', { transactions: [{ date: 'today', amount: 5, description: 'X' }] }, 'YYYY-MM-DD'],
      ['budget_add_transactions', { transactions: [{ date: '2027-02-10', amount: 5, description: 'X', category: 'Boats' }] }, 'no category called'],
      ['budget_change_setup', { category: 'Groceries', target: 5 }, "doesn't fit"],
      ['house_save', { what: 'items', fields: { name: 'X', color: 'red' } }, 'have no color'],
      ['delete', { what: 'everything', ids: ['x'] }, 'must be one of'],
      ['delete', { what: 'task', ids: ['x'] }, 'no task with id'],
    ]
    for (const [name, input, why] of WRONG) {
      const r = await use(name, input)
      expect(r.told, name).toMatchObject({ is_error: true, content: expect.stringContaining(why) })
      expect([...r.changes, ...r.proposals]).toEqual([])
    }
    expect(await all()).toEqual(before)
  })

  it('shows what was already changed when Claude stops halfway', async () => {
    answers = [looksUp(['tasks_add', { tasks: [{ name: 'Halfway' }] }]), { status: 400, type: 'error', error: { type: 'invalid_request_error', message: 'Your credit balance is too low' } }]
    const r = await ask({ text: 'Add Halfway' })
    expect(r.status).toBe(200)
    expect(r.body.reply).toContain('credit has run out')
    expect(r.body.changes.map((c) => c.text)).toEqual(['Added task “Halfway”'])
    await send(r.body.changes[0].undo)
  })
})

describe('ask claude: what the browser sends', () => {
  it('keeps a conversation that takes turns, and a clock that makes sense', () => {
    const q = parseQuestion({
      text: ' Hi ',
      now,
      zone: 'Not/AZone',
      page: 'javascript:alert(1)',
      history: [{ role: 'assistant', text: 'a' }, { role: 'user', text: 'b' }, { role: 'user', text: 'c' }, { role: 'assistant', text: 'd' }, { role: 'system', text: 'e' }, { role: 'user', text: 'f' }],
    })
    expect(q).toEqual({ text: 'Hi', now, zone: 'UTC', page: '/', history: [{ role: 'user', text: 'b\nc' }, { role: 'assistant', text: 'd' }] })
    expect(parseQuestion({ text: 'Hi' })).toMatch(/now/)
  })
  it("puts a moment on the person's own clock", () => {
    expect(onClock('2027-07-01T03:30:00.000Z', 'America/New_York')).toBe('2027-06-30T23:30')
    expect(onClock('2027-01-01T05:00:00.000Z', 'America/New_York')).toBe('2027-01-01T00:00')
  })
})
