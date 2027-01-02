/// <reference types="@cloudflare/workers-types" />
import { bump, insert, rememberPerson, update } from './db'
import { deleteStatements, restoreStatements, withDescendants } from './tasks'
import { DATE, ID, bad, json, notFound, now, readJson, type Json, type ModuleApi } from './http'
import { askHouse } from './houseAi'
import { CHORES, GENERAL, listOf, upkeepList } from '../src/modules/house/lib/lists'
import type { Item, Place } from '../src/modules/house/lib/model'
import { placeOfItem } from '../src/modules/house/lib/places'

/**
 * House API under /api/house. Places, items, facts, maintenance, contacts, repairs/projects and
 * providers are each their own table, one row per thing. The browser keeps a full copy (a house
 * is hundreds of rows, not millions) and sends small changes; every change bumps a version
 * number that other open browsers poll. Maintenance schedules are repeating tasks in Tasks.
 *
 * Deleting only marks a row (deleted_at), so undoing it puts everything back the way it was. What pointed at it keeps
 * pointing; `withoutDeleted` works out what that looks like meanwhile.
 */

type Field =
  | { type: 'text' | 'longtext' | 'num' | 'int' | 'bool' | 'tri' | 'date' | 'ref'; required?: boolean; min?: number }
  | { type: 'enum'; values: string[]; required?: boolean }
type Spec = Record<string, Field>

interface Resource {
  table: string
  spec: Spec
  /** Deleting erases the row; everything else is only marked, and can be brought back. */
  erase?: boolean
  /** Value written when a NOT NULL column is cleared. */
  defaults?: Json
  /** Has created_by / updated_at columns. */
  stamps?: { created: boolean; updated: boolean; updatedBy?: boolean }
}

const STAMPS = { created: true, updated: true }

export const RESOURCES: Record<string, Resource> = {
  places: {
    table: 'house_places',
    spec: {
      name: { type: 'text', required: true },
      parent_id: { type: 'ref' },
      kind: { type: 'enum', values: ['room', 'outside', 'spot'] },
      notes: { type: 'longtext' },
      position: { type: 'num' },
    },
    defaults: { kind: 'room', notes: '', position: 0 },
    stamps: STAMPS,
  },
  categories: {
    table: 'house_categories',
    erase: true,
    spec: { name: { type: 'text', required: true }, position: { type: 'num' } },
    defaults: { position: 0 },
  },
  items: {
    table: 'house_items',
    spec: {
      name: { type: 'text', required: true },
      place_id: { type: 'ref' },
      in_item_id: { type: 'ref' },
      category_id: { type: 'ref' },
      quantity: { type: 'int', min: 0 },
      notes: { type: 'longtext' },
      budget_txn_id: { type: 'ref' },
    },
    defaults: { quantity: 1, notes: '' },
    stamps: { created: true, updated: true, updatedBy: true },
  },
  facts: {
    table: 'house_facts',
    spec: {
      topic: { type: 'enum', values: ['filter', 'shutoff', 'size', 'other'] },
      label: { type: 'text', required: true },
      value: { type: 'longtext' },
      item_id: { type: 'ref' },
      place_id: { type: 'ref' },
      notes: { type: 'longtext' },
      position: { type: 'num' },
    },
    defaults: { topic: 'other', value: '', notes: '', position: 0 },
    stamps: STAMPS,
  },
  maintenance: {
    table: 'house_maintenance',
    spec: {
      name: { type: 'text', required: true },
      item_id: { type: 'ref' },
      place_id: { type: 'ref' },
      season: { type: 'enum', values: ['spring', 'summer', 'fall', 'winter'] },
      notes: { type: 'longtext' },
      position: { type: 'num' },
    },
    defaults: { notes: '', position: 0 },
    stamps: STAMPS,
  },
  contacts: {
    table: 'house_contacts',
    spec: {
      name: { type: 'text', required: true },
      trade: { type: 'text' },
      phone: { type: 'text' },
      email: { type: 'text' },
      website: { type: 'text' },
      hire_again: { type: 'tri' },
      notes: { type: 'longtext' },
    },
    defaults: { trade: '', phone: '', email: '', website: '', notes: '' },
    stamps: STAMPS,
  },
  jobs: {
    table: 'house_jobs',
    spec: {
      kind: { type: 'enum', values: ['repair', 'project'], required: true },
      title: { type: 'text', required: true },
      status: { type: 'enum', values: ['idea', 'planned', 'in_progress', 'done'] },
      item_id: { type: 'ref' },
      place_id: { type: 'ref' },
      contact_id: { type: 'ref' },
      started_on: { type: 'date' },
      done_on: { type: 'date' },
      budget_cents: { type: 'int', min: 0 },
      warranty_until: { type: 'date' },
      notes: { type: 'longtext' },
    },
    defaults: { status: 'planned', notes: '' },
    stamps: STAMPS,
  },
  providers: {
    table: 'house_providers',
    spec: {
      name: { type: 'text', required: true },
      service: { type: 'enum', values: ['power', 'gas', 'water', 'trash', 'internet', 'phone', 'insurance', 'other'] },
      account_number: { type: 'text' },
      phone: { type: 'text' },
      website: { type: 'text' },
      budget_category_id: { type: 'ref' },
      notes: { type: 'longtext' },
    },
    defaults: { service: 'other', account_number: '', phone: '', website: '', notes: '' },
    stamps: STAMPS,
  },
}

/** Keep only known fields, checked and converted to what SQLite stores. */
export function clean(body: Json, res: Pick<Resource, 'spec' | 'defaults'>, creating: boolean): Json | string {
  const out: Json = {}
  const defaults = res.defaults ?? {}
  for (const [k, f] of Object.entries(res.spec)) {
    if (!(k in body)) {
      if (creating && f.required) return `${k} is required`
      continue
    }
    const v = body[k]
    if (v === null || v === undefined || v === '') {
      if (f.required) return `${k} is required`
      out[k] = k in defaults ? defaults[k] : null
      continue
    }
    switch (f.type) {
      case 'text':
      case 'longtext':
        if (typeof v !== 'string') return `${k} must be text`
        if (f.required && !v.trim()) return `${k} is required`
        out[k] = v.slice(0, f.type === 'text' ? 300 : 5000)
        break
      case 'num':
      case 'int':
        if (typeof v !== 'number' || !Number.isFinite(v)) return `${k} must be a number`
        if (f.type === 'int' && f.min !== undefined && Math.round(v) < f.min) return `${k} is out of range`
        out[k] = f.type === 'int' ? Math.round(v) : v
        break
      case 'bool':
        out[k] = v ? 1 : 0
        break
      case 'tri':
        out[k] = v ? 1 : 0
        break
      case 'date':
        if (typeof v !== 'string' || !DATE.test(v)) return `${k} must be YYYY-MM-DD`
        out[k] = v
        break
      case 'ref':
        if (typeof v !== 'string' || !ID.test(v)) return `${k} is not a valid id`
        out[k] = v
        break
      case 'enum':
        if (typeof v !== 'string' || !f.values.includes(v)) return `${k} must be one of ${f.values.join(', ')}`
        out[k] = v
        break
    }
  }
  return out
}

/** House also shows when upkeep is due (Tasks) and what things cost (Budget), so their changes move its version on too. */
const version = (db: D1Database) =>
  db.prepare('SELECT (SELECT v FROM house_version WHERE id = 1) + (SELECT v FROM tasks_version WHERE id = 1) + (SELECT v FROM budget_version WHERE id = 1) AS v')
const readVersion = (r: D1Result) => (r.results[0] as { v: number } | undefined)?.v ?? 0

/** Run statements plus the version bump in one transaction and answer with the new version. */
async function commit(db: D1Database, stmts: D1PreparedStatement[], extra: Json = {}): Promise<Response> {
  try {
    const res = await db.batch([...stmts, bump(db, 'house_version'), version(db)])
    return json({ ok: true, version: readVersion(res[res.length - 1]), ...extra })
  } catch (e) {
    const why = (e as Error).message
    if (/FOREIGN KEY/i.test(why)) return bad('Something it points to (a place, item, contact or category) no longer exists. Reload and try again.')
    if (/UNIQUE constraint failed: house_categories/i.test(why)) return bad('There is already a category with that name.')
    throw e
  }
}

/** A repeating schedule sent with a maintenance item, already parsed by the browser. Null takes it off. */
interface Schedule {
  due_date: string
  due_string: string
  recurrence: Json | null
}

export function parseSchedule(v: unknown): Schedule | null | string {
  if (v === undefined || v === null) return null
  if (typeof v !== 'object') return 'schedule must be an object'
  const s = v as Json
  if (typeof s.due_date !== 'string' || !DATE.test(s.due_date)) return 'schedule.due_date must be YYYY-MM-DD'
  if (typeof s.due_string !== 'string') return 'schedule.due_string is required'
  if (s.recurrence !== null && s.recurrence !== undefined) {
    const r = s.recurrence as Json
    if (typeof r !== 'object' || !['day', 'week', 'month', 'year'].includes(r.freq as string)) return 'schedule.recurrence is not valid'
    if (JSON.stringify(r).length > 1000) return 'schedule.recurrence is too large'
  }
  return { due_date: s.due_date, due_string: s.due_string.slice(0, 200), recurrence: (s.recurrence as Json) ?? null }
}

/** The repeating task of a maintenance item. One deleted in Tasks doesn't count: the item stays, without a schedule. */
async function maintenanceTask(db: D1Database, id: string): Promise<{ name: string; place_id: string | null; item_id: string | null; task_id: string | null; project_id: string | null; section_id: string | null } | null> {
  return db
    .prepare('SELECT m.name, m.place_id, m.item_id, t.id AS task_id, t.project_id, t.section_id FROM house_maintenance m LEFT JOIN tasks t ON t.id = m.task_id AND t.deletion_id IS NULL WHERE m.id = ?1')
    .bind(id)
    .first()
}

type Row = Json & { id: string; deleted_at: string | null }
type Rows = Record<'places' | 'items' | 'facts' | 'maintenance' | 'contacts' | 'jobs' | 'providers', Row[]>

/**
 * The house without what's deleted. What was in a deleted room, shelf or bin shows one level up, a fact about a deleted
 * thing goes with it, and a link to something deleted is empty.
 */
export function withoutDeleted(all: Rows): Rows {
  const by = (rows: Row[]) => new Map(rows.map((r) => [r.id, r]))
  const [places, items, contacts] = [by(all.places), by(all.items), by(all.contacts)]
  const live = (rows: Map<string, Row>, id: unknown) => (typeof id === 'string' && rows.get(id)?.deleted_at === null ? id : null)
  /** The name of something that was deleted since, so an old repair still says who did it and on what. */
  const was = (rows: Map<string, Row>, id: unknown) => (typeof id === 'string' && rows.get(id)?.deleted_at ? rows.get(id)!.name : null)
  /** The place, or the nearest one around it that's still there. */
  const placeOf = (id: unknown): string | null => {
    let at = typeof id === 'string' ? places.get(id) : undefined
    for (let i = 0; at?.deleted_at && i < 50; i++) at = places.get(at.parent_id as string)
    return at && !at.deleted_at ? at.id : null
  }
  const here = (rows: Row[]) => rows.filter((r) => !r.deleted_at)
  return {
    places: here(all.places).map((p) => {
      const parent_id = placeOf(p.parent_id)
      return { ...p, parent_id, kind: !parent_id && p.kind === 'spot' ? 'room' : p.kind }
    }),
    items: here(all.items).map((i) => {
      let place = i.place_id
      let bin = items.get(i.in_item_id as string)
      for (let n = 0; bin?.deleted_at && n < 50; n++) {
        place ??= bin.place_id
        bin = items.get(bin.in_item_id as string)
      }
      return { ...i, place_id: placeOf(place), in_item_id: bin && !bin.deleted_at ? bin.id : null }
    }),
    facts: here(all.facts)
      .filter((f) => !f.item_id || live(items, f.item_id))
      .map((f) => ({ ...f, place_id: placeOf(f.place_id) })),
    maintenance: here(all.maintenance).map((m) => ({ ...m, item_id: live(items, m.item_id), place_id: placeOf(m.place_id) })),
    contacts: here(all.contacts),
    jobs: here(all.jobs).map((j) => ({
      ...j,
      item_id: live(items, j.item_id),
      place_id: placeOf(j.place_id),
      contact_id: live(contacts, j.contact_id),
      item_was: was(items, j.item_id),
      contact_was: was(contacts, j.contact_id),
    })),
    providers: here(all.providers),
  }
}

/** How long something deleted is listed under Recently deleted. */
const DELETED_DAYS = 30

/** True when putting `id` inside `target` would put it inside itself, however far down. */
async function insideItself(db: D1Database, table: 'house_places' | 'house_items', column: 'parent_id' | 'in_item_id', id: string, target: unknown): Promise<boolean> {
  if (typeof target !== 'string') return false
  const loop = await db
    .prepare(
      `WITH RECURSIVE up(id) AS (SELECT ?1 UNION SELECT t.${column} FROM ${table} t JOIN up ON t.id = up.id WHERE t.${column} IS NOT NULL)
       SELECT 1 FROM up WHERE id = ?2`,
    )
    .bind(target, id)
    .first()
  return !!loop
}
export const itemInsideItself = (db: D1Database, id: string, bin: unknown) => insideItself(db, 'house_items', 'in_item_id', id, bin)

/**
 * Where a maintenance item's task goes in Tasks (see `upkeepList`): by its own place, or else where its thing is kept.
 * Answers for several at once, so a change of place can be compared. `stmts` makes the Chores list when there is none.
 */
async function taskLists(db: D1Database, wanted: { place_id?: unknown; item_id?: unknown }[]) {
  const [places, items, projects, sections] = await db.batch([
    db.prepare('SELECT id, name, parent_id, kind FROM house_places'),
    db.prepare('SELECT id, place_id, in_item_id FROM house_items'),
    db.prepare('SELECT id, name FROM task_projects WHERE archived = 0 AND deletion_id IS NULL ORDER BY position'),
    db.prepare('SELECT id, name, project_id FROM task_sections WHERE deletion_id IS NULL ORDER BY position'),
  ])
  const all = projects.results as { id: string; name: string }[]
  const secs = sections.results as { id: string; name: string; project_id: string | null }[]
  const kept = items.results as unknown as Item[]
  const stmts: D1PreparedStatement[] = []
  if (!listOf(all, CHORES)) {
    // The usual ids may belong to a list that was deleted or archived.
    const free = async (table: string, id: string) => ((await db.prepare(`SELECT 1 FROM ${table} WHERE id = ?1`).bind(id).first()) ? crypto.randomUUID() : id)
    const chores = { ...CHORES, id: await free('task_projects', CHORES.id) }
    const general = { ...GENERAL, id: await free('task_sections', GENERAL.id), project_id: chores.id }
    const pos = await db.prepare('SELECT COALESCE(MAX(position), 0) + 1 AS p FROM task_projects').first<{ p: number }>()
    stmts.push(insert(db, 'task_projects', { ...chores, position: pos?.p ?? 1 }), insert(db, 'task_sections', { ...general, position: 1 }))
    all.push(chores)
    secs.push(general)
  }
  const lists = wanted.map((m) => {
    const thing = kept.find((i) => i.id === m.item_id)
    const place = (m.place_id as string | null) ?? (thing && placeOfItem(kept, thing))
    return upkeepList(place, places.results as unknown as Place[], all, secs)
  })
  return { lists, stmts }
}

export async function loadHouse(db: D1Database, who: string | null) {
  await rememberPerson(db, who)
  const since = new Date(Date.now() - 400 * 86400000).toISOString().slice(0, 7)
  const [ver, places, categories, items, facts, maint, contacts, jobs, jobTxns, providers, budgetCats, spend, itemTxns, people] = await db.batch([
    version(db),
    db.prepare('SELECT * FROM house_places ORDER BY position, name'),
    db.prepare('SELECT * FROM house_categories ORDER BY position, name'),
    db.prepare('SELECT * FROM house_items ORDER BY name COLLATE NOCASE'),
    db.prepare('SELECT * FROM house_facts ORDER BY position, created_at'),
    db.prepare(
      `SELECT m.*, t.id AS live_task_id, t.due_date, t.due_string, t.completed_at AS task_completed_at, t.content AS task_content,
              (SELECT MAX(c.completed_at) FROM task_completions c WHERE c.task_id = m.task_id) AS last_done_at,
              (SELECT COUNT(*) FROM task_completions c WHERE c.task_id = m.task_id) AS times_done
       FROM house_maintenance m LEFT JOIN tasks t ON t.id = m.task_id AND t.deletion_id IS NULL
       ORDER BY m.position, m.created_at`,
    ),
    db.prepare('SELECT * FROM house_contacts ORDER BY name COLLATE NOCASE'),
    db.prepare('SELECT * FROM house_jobs ORDER BY COALESCE(done_on, started_on, created_at) DESC'),
    db.prepare(
      `SELECT j.job_id, j.txn_id, t.date, t.amount_cents, t.description, t.kind
       FROM house_job_txns j JOIN budget_txns t ON t.id = j.txn_id AND t.deleted_at IS NULL ORDER BY t.date`,
    ),
    db.prepare('SELECT * FROM house_providers ORDER BY service, name'),
    db.prepare('SELECT id, name, kind, archived FROM budget_categories ORDER BY position, name'),
    db
      .prepare(
        `SELECT t.category_id, t.month, SUM(CASE WHEN t.kind = 'expense' THEN t.amount_cents ELSE -t.amount_cents END) AS cents, COUNT(*) AS n
         FROM budget_txns t
         WHERE t.deleted_at IS NULL AND t.month >= ?1 AND t.category_id IN (SELECT budget_category_id FROM house_providers WHERE budget_category_id IS NOT NULL)
         GROUP BY t.category_id, t.month ORDER BY t.month`,
      )
      .bind(since),
    db.prepare(
      `SELECT t.id, t.date, t.amount_cents, t.description FROM budget_txns t
       WHERE t.deleted_at IS NULL AND t.id IN (SELECT budget_txn_id FROM house_items WHERE budget_txn_id IS NOT NULL)`,
    ),
    db.prepare('SELECT * FROM app_people ORDER BY name'),
  ])
  const all: Rows = {
    places: places.results as Row[],
    items: items.results as Row[],
    facts: facts.results as Row[],
    maintenance: maint.results.map((m) => {
      const { live_task_id, ...row } = m as Row
      return { ...row, task_id: live_task_id } as unknown as Row
    }),
    contacts: contacts.results as Row[],
    jobs: jobs.results as Row[],
    providers: providers.results as Row[],
  }
  const recently = new Date(Date.now() - DELETED_DAYS * 86400000).toISOString()
  return {
    version: readVersion(ver),
    me: who,
    ...withoutDeleted(all),
    /** Recently deleted, newest first. */
    deleted: Object.entries(all)
      .flatMap(([kind, rows]) => rows.filter((r) => r.deleted_at && r.deleted_at > recently).map((r) => ({ kind, id: r.id, name: (r.name ?? r.title ?? r.label) as string, deleted_at: r.deleted_at! })))
      .sort((a, b) => b.deleted_at.localeCompare(a.deleted_at)),
    categories: categories.results as Json[],
    jobTxns: jobTxns.results,
    budgetCategories: budgetCats.results.map((c) => ({ ...(c as Json), archived: !!(c as Json).archived })),
    providerSpend: spend.results,
    itemTxns: itemTxns.results,
    people: people.results,
  }
}
export type HouseData = Awaited<ReturnType<typeof loadHouse>>

export const houseApi: ModuleApi = async (req, db, who, path, env) => {
  const method = req.method

  if (path === '/version' && method === 'GET') return json({ version: (await version(db).first<{ v: number }>())?.v ?? 0 })
  if (path === '' && method === 'GET') return json(await loadHouse(db, who))

  // Search Budget transactions to link a purchase or a job's costs.
  if (path === '/txns' && method === 'GET') {
    const q = (new URL(req.url).searchParams.get('q') ?? '').trim().toLowerCase().slice(0, 100)
    const rows = await db
      .prepare(
        `SELECT t.id, t.date, t.amount_cents, t.description, t.kind, c.name AS category
         FROM budget_txns t LEFT JOIN budget_categories c ON c.id = t.category_id
         WHERE t.kind = 'expense' AND t.deleted_at IS NULL AND (?1 = '' OR instr(lower(t.description), ?1) > 0 OR instr(lower(c.name), ?1) > 0)
         ORDER BY t.date DESC LIMIT 40`,
      )
      .bind(q)
      .all()
    return json({ txns: rows.results })
  }

  if (path === '/ask' && method === 'POST') {
    const body = await readJson(req, 8_000_000)
    if (body instanceof Response) return body
    return askHouse(body, db, who, env?.ANTHROPIC_API_KEY)
  }

  const [kind, id, sub, subId, ...rest] = path.split('/').filter(Boolean)
  if (!kind || rest.length || (id !== undefined && !ID.test(id)) || (subId !== undefined && !ID.test(subId))) return notFound()

  // Link / unlink a Budget transaction to a job.
  if (kind === 'jobs' && id && sub === 'txns') {
    if (method === 'POST' && !subId) {
      const body = await readJson(req)
      if (body instanceof Response) return body
      if (typeof body.txn_id !== 'string' || !ID.test(body.txn_id)) return bad('txn_id is required')
      return commit(db, [db.prepare('INSERT OR IGNORE INTO house_job_txns (job_id, txn_id) VALUES (?1, ?2)').bind(id, body.txn_id)])
    }
    if (method === 'DELETE' && subId) {
      return commit(db, [db.prepare('DELETE FROM house_job_txns WHERE job_id = ?1 AND txn_id = ?2').bind(id, subId)])
    }
    return notFound()
  }

  const res = Object.hasOwn(RESOURCES, kind) ? RESOURCES[kind] : undefined
  if (!res) return notFound()

  // Bring back something deleted; a maintenance item's reminder task comes back with it.
  if (id && sub === 'restore' && !subId && method === 'POST' && !res.erase) {
    const stmts = [db.prepare(`UPDATE ${res.table} SET deleted_at = NULL WHERE id = ?1`).bind(id)]
    if (kind === 'maintenance') {
      const task = await db
        .prepare('SELECT t.deletion_id FROM house_maintenance m JOIN tasks t ON t.id = m.task_id WHERE m.id = ?1 AND m.deleted_at IS NOT NULL AND t.deletion_id IS NOT NULL')
        .bind(id)
        .first<{ deletion_id: string }>()
      if (task) stmts.push(...restoreStatements(db, task.deletion_id), bump(db, 'tasks_version'))
    }
    return commit(db, stmts)
  }
  if (sub) return notFound()

  if (method === 'POST' && !id) {
    const body = await readJson(req)
    if (body instanceof Response) return body
    if (typeof body.id !== 'string' || !ID.test(body.id)) return bad('id is required')
    const fields = clean(body, res, true)
    if (typeof fields === 'string') return bad(fields)
    // Sent again after a lost answer: it's already there (and so is its task).
    const there = await db.prepare(`SELECT * FROM ${res.table} WHERE id = ?1`).bind(body.id).first<Json>()
    if (there) return commit(db, [], { row: there })
    if (kind === 'items' && fields.in_item_id === body.id) return bad("An item can't go inside itself")
    const row: Json = { id: body.id, ...fields }
    if (res.stamps?.created) row.created_by = who
    const stmts: D1PreparedStatement[] = []

    if (kind === 'maintenance') {
      const sched = parseSchedule(body.schedule)
      if (typeof sched === 'string') return bad(sched)
      if (sched) {
        const { lists, stmts: made } = await taskLists(db, [fields])
        const taskId = crypto.randomUUID()
        stmts.push(...made)
        stmts.push(
          insert(db, 'tasks', {
            id: taskId,
            content: fields.name,
            description: 'House maintenance',
            ...lists[0],
            position: Date.now() / 1000,
            due_date: sched.due_date,
            due_string: sched.due_string,
            recurrence: sched.recurrence ? JSON.stringify(sched.recurrence) : null,
            created_by: who,
          }),
          bump(db, 'tasks_version'),
        )
        row.task_id = taskId
      }
    }
    stmts.unshift(insert(db, res.table, row))
    // The task must exist before the maintenance row points at it.
    if (kind === 'maintenance' && row.task_id) stmts.push(stmts.shift()!)
    return commit(db, stmts, { row })
  }

  if (method === 'PATCH' && id) {
    const body = await readJson(req)
    if (body instanceof Response) return body
    const fields = clean(body, res, false)
    if (typeof fields === 'string') return bad(fields)
    const stmts: D1PreparedStatement[] = []
    if (!res.erase && (await db.prepare(`SELECT 1 FROM ${res.table} WHERE id = ?1 AND deleted_at IS NOT NULL`).bind(id).first()))
      return bad('it was deleted meanwhile. It can be brought back under Recently deleted.')
    if (kind === 'places' && (await insideItself(db, 'house_places', 'parent_id', id, fields.parent_id))) return bad("A place can't go inside itself")
    if (kind === 'items' && (await itemInsideItself(db, id, fields.in_item_id))) return bad("An item can't go inside itself")
    if (kind === 'maintenance') {
      const sched = parseSchedule(body.schedule)
      if (typeof sched === 'string') return bad(sched)
      const m = await maintenanceTask(db, id)
      if (!m) return notFound()
      if (body.schedule === null) {
        // No reminder any more: its task goes, what was done stays.
        if (m.task_id) stmts.push(...(await deleteStatements(db, 'tasks', m.task_id, crypto.randomUUID(), who)), bump(db, 'tasks_version'))
      } else if (m.task_id && (sched || fields.name || 'place_id' in fields || 'item_id' in fields)) {
        const t: Json = { updated_at: now(), updated_by: who }
        if ('place_id' in fields || 'item_id' in fields) {
          // Another place: its task moves to that list, unless someone put it in a list of their own choice.
          const { lists: [was, is], stmts: made } = await taskLists(db, [m, { ...m, ...fields }])
          const same = (a: typeof is, b: typeof is) => a.project_id === b.project_id && a.section_id === b.section_id
          if (same(was, m) && !same(was, is)) {
            stmts.push(...made)
            Object.assign(t, is)
            // Its sub-tasks come along.
            for (const sub of await withDescendants(db, m.task_id, false)) if (sub !== m.task_id) stmts.push(update(db, 'tasks', sub, { ...is }))
          }
        }
        if (fields.name) t.content = fields.name
        if (sched) Object.assign(t, { due_date: sched.due_date, due_string: sched.due_string, recurrence: sched.recurrence ? JSON.stringify(sched.recurrence) : null, completed_at: null })
        stmts.push(update(db, 'tasks', m.task_id, t), bump(db, 'tasks_version'))
      } else if (sched) {
        const { lists, stmts: made } = await taskLists(db, [{ ...m, ...fields }])
        const taskId = crypto.randomUUID()
        stmts.push(
          ...made,
          insert(db, 'tasks', {
            id: taskId,
            content: (fields.name as string) ?? m.name,
            description: 'House maintenance',
            ...lists[0],
            position: Date.now() / 1000,
            due_date: sched.due_date,
            due_string: sched.due_string,
            recurrence: sched.recurrence ? JSON.stringify(sched.recurrence) : null,
            created_by: who,
          }),
          bump(db, 'tasks_version'),
        )
        fields.task_id = taskId
      }
    }
    if (!Object.keys(fields).length && !stmts.length) return bad('Nothing to change')
    if (res.stamps?.updated) fields.updated_at = now()
    if (res.stamps?.updatedBy) fields.updated_by = who
    if (Object.keys(fields).length) stmts.push(update(db, res.table, id, fields))
    return commit(db, stmts)
  }

  if (method === 'DELETE' && id) {
    if (res.erase) return commit(db, [db.prepare(`DELETE FROM ${res.table} WHERE id = ?1`).bind(id)])
    const stmts = [db.prepare(`UPDATE ${res.table} SET deleted_at = ?2 WHERE id = ?1 AND deleted_at IS NULL`).bind(id, now())]
    if (kind === 'maintenance') {
      // Its reminder task goes too; the done log (task completions) stays in Tasks history.
      const m = await maintenanceTask(db, id)
      if (m?.task_id) stmts.push(...(await deleteStatements(db, 'tasks', m.task_id, crypto.randomUUID(), who)), bump(db, 'tasks_version'))
    }
    return commit(db, stmts)
  }

  return notFound()
}
