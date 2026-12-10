/// <reference types="@cloudflare/workers-types" />
import { DATE, ID, bad, json, notFound, now, readJson, type Json, type ModuleApi } from './http'
import { askHouse } from './houseAi'

/**
 * House API under /api/house. Places, items, facts, maintenance, contacts, repairs/projects and
 * providers are each their own table, one row per thing. The browser keeps a full copy (a house
 * is hundreds of rows, not millions) and sends small changes; every change bumps a version
 * number that other open browsers poll. Maintenance schedules are repeating tasks in Tasks.
 */

type Field =
  | { type: 'text' | 'longtext' | 'num' | 'int' | 'bool' | 'tri' | 'date' | 'ref'; required?: boolean; min?: number }
  | { type: 'enum'; values: string[]; required?: boolean }
type Spec = Record<string, Field>

interface Resource {
  table: string
  spec: Spec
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

export const bump = (db: D1Database) => db.prepare('UPDATE house_version SET v = v + 1 WHERE id = 1 RETURNING v')
const bumpTasks = (db: D1Database) => db.prepare('UPDATE tasks_version SET v = v + 1 WHERE id = 1')

/** Run statements plus the version bump in one transaction and answer with the new version. */
async function commit(db: D1Database, stmts: D1PreparedStatement[], extra: Json = {}): Promise<Response> {
  let res: D1Result[]
  try {
    res = await db.batch([...stmts, bump(db)])
  } catch (e) {
    if (/FOREIGN KEY/i.test((e as Error).message)) return bad('Something it points to (a place, item, contact or category) no longer exists. Reload and try again.')
    throw e
  }
  const v = (res[res.length - 1].results[0] as { v: number } | undefined)?.v ?? 0
  return json({ ok: true, version: v, ...extra })
}

export function insert(db: D1Database, table: string, fields: Json) {
  const cols = Object.keys(fields)
  return db.prepare(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map((_, i) => `?${i + 1}`).join(', ')})`).bind(...Object.values(fields))
}

export function update(db: D1Database, table: string, id: string, fields: Json) {
  const cols = Object.keys(fields)
  return db.prepare(`UPDATE ${table} SET ${cols.map((c, i) => `${c} = ?${i + 2}`).join(', ')} WHERE id = ?1`).bind(id, ...Object.values(fields))
}

const nameFromEmail = (email: string) => {
  const local = email.split('@')[0].replace(/[._-]+/g, ' ').replace(/\d+/g, '').trim()
  return local ? local[0].toUpperCase() + local.slice(1) : email
}

/** A repeating schedule sent with a maintenance item, already parsed by the browser. */
interface Schedule {
  due_date: string
  due_string: string
  recurrence: Json | null
}

export function parseSchedule(v: unknown): Schedule | null | string {
  if (v === undefined) return null
  if (!v || typeof v !== 'object') return 'schedule must be an object'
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

/** The Tasks project that holds house maintenance; made on first use. */
async function homeProjectId(db: D1Database): Promise<{ id: string; stmts: D1PreparedStatement[] }> {
  const found = await db.prepare("SELECT id FROM task_projects WHERE name = 'Home' AND archived = 0 ORDER BY position LIMIT 1").first<{ id: string }>()
  if (found) return { id: found.id, stmts: [] }
  const id = crypto.randomUUID()
  const pos = await db.prepare('SELECT COALESCE(MAX(position), 0) + 1 AS p FROM task_projects').first<{ p: number }>()
  return { id, stmts: [db.prepare("INSERT INTO task_projects (id, name, color, position) VALUES (?1, 'Home', 'teal', ?2)").bind(id, pos?.p ?? 1)] }
}

async function loadAll(db: D1Database, who: string | null) {
  if (who) await db.prepare('INSERT OR IGNORE INTO app_people (email, name) VALUES (?1, ?2)').bind(who, nameFromEmail(who)).run()
  const since = new Date(Date.now() - 400 * 86400000).toISOString().slice(0, 7)
  const [ver, places, categories, items, facts, maint, contacts, jobs, jobTxns, providers, budgetCats, spend, itemTxns, people] = await db.batch([
    db.prepare('SELECT v FROM house_version WHERE id = 1'),
    db.prepare('SELECT * FROM house_places ORDER BY position, name'),
    db.prepare('SELECT * FROM house_categories ORDER BY position, name'),
    db.prepare('SELECT * FROM house_items ORDER BY name COLLATE NOCASE'),
    db.prepare('SELECT * FROM house_facts ORDER BY position, created_at'),
    db.prepare(
      `SELECT m.*, t.due_date, t.due_string, t.completed_at AS task_completed_at, t.content AS task_content,
              (SELECT MAX(c.completed_at) FROM task_completions c WHERE c.task_id = m.task_id) AS last_done_at,
              (SELECT COUNT(*) FROM task_completions c WHERE c.task_id = m.task_id) AS times_done
       FROM house_maintenance m LEFT JOIN tasks t ON t.id = m.task_id
       ORDER BY m.position, m.created_at`,
    ),
    db.prepare('SELECT * FROM house_contacts ORDER BY name COLLATE NOCASE'),
    db.prepare('SELECT * FROM house_jobs ORDER BY COALESCE(done_on, started_on, created_at) DESC'),
    db.prepare(
      `SELECT j.job_id, j.txn_id, t.date, t.amount_cents, t.description, t.kind
       FROM house_job_txns j JOIN budget_txns t ON t.id = j.txn_id ORDER BY t.date`,
    ),
    db.prepare('SELECT * FROM house_providers ORDER BY service, name'),
    db.prepare('SELECT id, name, kind, archived FROM budget_categories ORDER BY position, name'),
    db
      .prepare(
        `SELECT t.category_id, t.month, SUM(CASE WHEN t.kind = 'expense' THEN t.amount_cents ELSE -t.amount_cents END) AS cents, COUNT(*) AS n
         FROM budget_txns t
         WHERE t.month >= ?1 AND t.category_id IN (SELECT budget_category_id FROM house_providers WHERE budget_category_id IS NOT NULL)
         GROUP BY t.category_id, t.month ORDER BY t.month`,
      )
      .bind(since),
    db.prepare(
      `SELECT t.id, t.date, t.amount_cents, t.description FROM budget_txns t
       WHERE t.id IN (SELECT budget_txn_id FROM house_items WHERE budget_txn_id IS NOT NULL)`,
    ),
    db.prepare('SELECT * FROM app_people ORDER BY name'),
  ])
  return {
    version: (ver.results[0] as { v: number } | undefined)?.v ?? 0,
    me: who,
    places: places.results,
    categories: categories.results,
    items: items.results,
    facts: facts.results,
    maintenance: maint.results,
    contacts: contacts.results,
    jobs: jobs.results,
    jobTxns: jobTxns.results,
    providers: providers.results,
    budgetCategories: budgetCats.results.map((c) => ({ ...(c as Json), archived: !!(c as Json).archived })),
    providerSpend: spend.results,
    itemTxns: itemTxns.results,
    people: people.results,
  }
}
export type HouseData = Awaited<ReturnType<typeof loadAll>>

export const houseApi: ModuleApi = async (req, db, who, path, env) => {
  const method = req.method

  if (path === '/version' && method === 'GET') {
    const r = await db.prepare('SELECT v FROM house_version WHERE id = 1').first<{ v: number }>()
    return json({ version: r?.v ?? 0 })
  }
  if (path === '' && method === 'GET') return json(await loadAll(db, who))

  // Search Budget transactions to link a purchase or a job's costs.
  if (path === '/txns' && method === 'GET') {
    const q = (new URL(req.url).searchParams.get('q') ?? '').trim().slice(0, 100)
    const like = `%${q.replace(/[%_]/g, '')}%`
    const rows = await db
      .prepare(
        `SELECT t.id, t.date, t.amount_cents, t.description, t.kind, c.name AS category
         FROM budget_txns t LEFT JOIN budget_categories c ON c.id = t.category_id
         WHERE t.kind = 'expense' AND (?1 = '' OR t.description LIKE ?2 OR c.name LIKE ?2)
         ORDER BY t.date DESC LIMIT 40`,
      )
      .bind(q, like)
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
  if (sub) return notFound()

  const res = Object.hasOwn(RESOURCES, kind) ? RESOURCES[kind] : undefined
  if (!res) return notFound()

  if (method === 'POST' && !id) {
    const body = await readJson(req)
    if (body instanceof Response) return body
    if (typeof body.id !== 'string' || !ID.test(body.id)) return bad('id is required')
    const fields = clean(body, res, true)
    if (typeof fields === 'string') return bad(fields)
    const row: Json = { id: body.id, ...fields }
    if (res.stamps?.created) row.created_by = who
    const stmts: D1PreparedStatement[] = []

    if (kind === 'maintenance') {
      const sched = parseSchedule(body.schedule)
      if (typeof sched === 'string') return bad(sched)
      if (sched) {
        const home = await homeProjectId(db)
        const taskId = crypto.randomUUID()
        stmts.push(...home.stmts)
        stmts.push(
          insert(db, 'tasks', {
            id: taskId,
            content: fields.name,
            description: 'House maintenance',
            project_id: home.id,
            position: Date.now() / 1000,
            due_date: sched.due_date,
            due_string: sched.due_string,
            recurrence: sched.recurrence ? JSON.stringify(sched.recurrence) : null,
            created_by: who,
          }),
          bumpTasks(db),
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
    if (kind === 'places' && fields.parent_id) {
      // A place can't go inside itself or one of its own spots.
      let at: string | null = fields.parent_id as string
      for (let i = 0; at && i < 50; i++) {
        if (at === id) return bad("A place can't go inside itself")
        at = (await db.prepare('SELECT parent_id FROM house_places WHERE id = ?1').bind(at).first<{ parent_id: string | null }>())?.parent_id ?? null
      }
    }
    if (kind === 'items' && fields.in_item_id === id) return bad("An item can't go inside itself")
    if (kind === 'maintenance') {
      const sched = parseSchedule(body.schedule)
      if (typeof sched === 'string') return bad(sched)
      const m = await db.prepare('SELECT task_id FROM house_maintenance WHERE id = ?1').bind(id).first<{ task_id: string | null }>()
      if (!m) return notFound()
      if (m.task_id && (sched || fields.name)) {
        const t: Json = { updated_at: now(), updated_by: who }
        if (fields.name) t.content = fields.name
        if (sched) Object.assign(t, { due_date: sched.due_date, due_string: sched.due_string, recurrence: sched.recurrence ? JSON.stringify(sched.recurrence) : null, completed_at: null })
        stmts.push(update(db, 'tasks', m.task_id, t), bumpTasks(db))
      } else if (sched) {
        const home = await homeProjectId(db)
        const taskId = crypto.randomUUID()
        stmts.push(
          ...home.stmts,
          insert(db, 'tasks', {
            id: taskId,
            content: (fields.name as string) ?? (await db.prepare('SELECT name FROM house_maintenance WHERE id = ?1').bind(id).first<{ name: string }>())?.name ?? 'Maintenance',
            description: 'House maintenance',
            project_id: home.id,
            position: Date.now() / 1000,
            due_date: sched.due_date,
            due_string: sched.due_string,
            recurrence: sched.recurrence ? JSON.stringify(sched.recurrence) : null,
            created_by: who,
          }),
          bumpTasks(db),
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
    const stmts: D1PreparedStatement[] = []
    if (kind === 'places') {
      // What was in the place moves up to the place around it.
      const p = await db.prepare('SELECT parent_id FROM house_places WHERE id = ?1').bind(id).first<{ parent_id: string | null }>()
      const up = p?.parent_id ?? null
      stmts.push(
        db.prepare("UPDATE house_places SET parent_id = ?2, kind = CASE WHEN ?2 IS NULL AND kind = 'spot' THEN 'room' ELSE kind END WHERE parent_id = ?1").bind(id, up),
        db.prepare('UPDATE house_items SET place_id = ?2 WHERE place_id = ?1').bind(id, up),
      )
    }
    if (kind === 'items') {
      // Things inside a deleted bin stay where the bin was.
      const it = await db.prepare('SELECT place_id FROM house_items WHERE id = ?1').bind(id).first<{ place_id: string | null }>()
      stmts.push(db.prepare('UPDATE house_items SET in_item_id = NULL, place_id = COALESCE(place_id, ?2) WHERE in_item_id = ?1').bind(id, it?.place_id ?? null))
    }
    if (kind === 'maintenance') {
      // Its reminder task goes too; the done log (task completions) stays in Tasks history.
      const m = await db.prepare('SELECT task_id FROM house_maintenance WHERE id = ?1').bind(id).first<{ task_id: string | null }>()
      stmts.push(db.prepare(`DELETE FROM ${res.table} WHERE id = ?1`).bind(id))
      if (m?.task_id) stmts.push(db.prepare('DELETE FROM tasks WHERE id = ?1 OR parent_id = ?1').bind(m.task_id), bumpTasks(db))
      return commit(db, stmts)
    }
    stmts.push(db.prepare(`DELETE FROM ${res.table} WHERE id = ?1`).bind(id))
    return commit(db, stmts)
  }

  return notFound()
}
