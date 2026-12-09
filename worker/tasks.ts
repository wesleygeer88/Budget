/// <reference types="@cloudflare/workers-types" />

/**
 * Tasks API under /api/tasks. The browser keeps a full copy of the open tasks and
 * sends small changes; every change bumps a version number that other open browsers poll.
 */

type Json = Record<string, unknown>
type FieldType = 'text' | 'longtext' | 'num' | 'int' | 'bool' | 'date' | 'time' | 'json' | 'ref'
type Spec = Record<string, { type: FieldType; required?: boolean }>

const now = () => new Date().toISOString()
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })
const bad = (msg: string) => json({ error: msg }, 400)

const DATE = /^\d{4}-\d{2}-\d{2}$/
const TIME = /^\d{2}:\d{2}$/
const ID = /^[A-Za-z0-9_-]{1,64}$/

const PROJECT: Spec = {
  name: { type: 'text', required: true },
  color: { type: 'text' },
  position: { type: 'num' },
  favorite: { type: 'bool' },
  archived: { type: 'bool' },
}
const SECTION: Spec = {
  project_id: { type: 'ref' },
  name: { type: 'text', required: true },
  position: { type: 'num' },
}
const LABEL: Spec = {
  name: { type: 'text', required: true },
  color: { type: 'text' },
  position: { type: 'num' },
}
const TASK: Spec = {
  content: { type: 'text', required: true },
  description: { type: 'longtext' },
  project_id: { type: 'ref' },
  section_id: { type: 'ref' },
  parent_id: { type: 'ref' },
  position: { type: 'num' },
  priority: { type: 'int' },
  due_date: { type: 'date' },
  due_time: { type: 'time' },
  due_string: { type: 'text' },
  recurrence: { type: 'json' },
  labels: { type: 'json' },
  assignee: { type: 'text' },
}

/** Keep only known fields, checked and converted to what SQLite stores. */
function clean(body: Json, spec: Spec, creating: boolean): Json | string {
  const out: Json = {}
  for (const [k, { type, required }] of Object.entries(spec)) {
    if (!(k in body)) {
      if (creating && required) return `${k} is required`
      continue
    }
    const v = body[k]
    if (v === null || v === undefined || v === '') {
      if (required) return `${k} is required`
      out[k] = type === 'json' && k === 'labels' ? '[]' : type === 'longtext' ? '' : null
      continue
    }
    switch (type) {
      case 'text':
      case 'longtext': {
        if (typeof v !== 'string') return `${k} must be text`
        const max = type === 'text' ? 500 : 20000
        out[k] = v.slice(0, max)
        break
      }
      case 'ref':
        if (typeof v !== 'string' || !ID.test(v)) return `${k} is not a valid id`
        out[k] = v
        break
      case 'num':
      case 'int':
        if (typeof v !== 'number' || !Number.isFinite(v)) return `${k} must be a number`
        out[k] = type === 'int' ? Math.round(v) : v
        break
      case 'bool':
        out[k] = v ? 1 : 0
        break
      case 'date':
        if (typeof v !== 'string' || !DATE.test(v)) return `${k} must be YYYY-MM-DD`
        out[k] = v
        break
      case 'time':
        if (typeof v !== 'string' || !TIME.test(v)) return `${k} must be HH:MM`
        out[k] = v
        break
      case 'json': {
        const s = JSON.stringify(v)
        if (s.length > 5000) return `${k} is too large`
        out[k] = s
        break
      }
    }
  }
  if ('priority' in out && ![1, 2, 3, 4].includes(out.priority as number)) return 'priority must be 1-4'
  return out
}

function parseRow(row: Json, jsonCols: string[]): Json {
  const r = { ...row }
  for (const c of jsonCols) if (typeof r[c] === 'string') r[c] = JSON.parse(r[c] as string)
  return r
}

const bump = (db: D1Database) => db.prepare('UPDATE tasks_version SET v = v + 1 WHERE id = 1 RETURNING v')

async function readJson(req: Request): Promise<Json | Response> {
  const text = await req.text()
  if (text.length > 100_000) return json({ error: 'Too large' }, 413)
  try {
    const v = text ? JSON.parse(text) : {}
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error()
    return v as Json
  } catch {
    return bad('Body must be a JSON object')
  }
}

/** Run statements plus the version bump in one transaction and answer with the new version. */
async function commit(db: D1Database, stmts: D1PreparedStatement[]): Promise<Response> {
  const res = await db.batch([...stmts, bump(db)])
  const v = (res[res.length - 1].results[0] as { v: number } | undefined)?.v ?? 0
  return json({ ok: true, version: v })
}

function insert(db: D1Database, table: string, id: string, fields: Json, extra: Json = {}) {
  const all = { id, ...fields, ...extra }
  const cols = Object.keys(all)
  return db.prepare(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map((_, i) => `?${i + 1}`).join(', ')})`).bind(...Object.values(all))
}

function update(db: D1Database, table: string, id: string, fields: Json, idCol = 'id') {
  const cols = Object.keys(fields)
  return db
    .prepare(`UPDATE ${table} SET ${cols.map((c, i) => `${c} = ?${i + 2}`).join(', ')} WHERE ${idCol} = ?1`)
    .bind(id, ...Object.values(fields))
}

/** A task and all its sub-tasks, any depth. */
async function withDescendants(db: D1Database, id: string, openOnly: boolean): Promise<string[]> {
  const rows = await db
    .prepare(
      `WITH RECURSIVE t(id) AS (SELECT ?1 UNION ALL SELECT tasks.id FROM tasks JOIN t ON tasks.parent_id = t.id ${openOnly ? 'WHERE tasks.completed_at IS NULL' : ''})
       SELECT id FROM t`,
    )
    .bind(id)
    .all<{ id: string }>()
  return rows.results.map((r) => r.id)
}

const nameFromEmail = (email: string) => {
  const local = email.split('@')[0].replace(/[._-]+/g, ' ').replace(/\d+/g, '').trim()
  return local ? local[0].toUpperCase() + local.slice(1) : email
}

export async function tasksApi(req: Request, db: D1Database, who: string | null, path: string): Promise<Response> {
  const method = req.method

  if (path === '/version' && method === 'GET') {
    const r = await db.prepare('SELECT v FROM tasks_version WHERE id = 1').first<{ v: number }>()
    return json({ version: r?.v ?? 0 })
  }

  if (path === '' && method === 'GET') {
    if (who) await db.prepare('INSERT OR IGNORE INTO app_people (email, name) VALUES (?1, ?2)').bind(who, nameFromEmail(who)).run()
    const cutoff = new Date(Date.now() - 30 * 86400000).toISOString()
    const [ver, projects, sections, labels, tasks, completions, people] = await db.batch([
      db.prepare('SELECT v FROM tasks_version WHERE id = 1'),
      db.prepare('SELECT * FROM task_projects ORDER BY position'),
      db.prepare('SELECT * FROM task_sections ORDER BY position'),
      db.prepare('SELECT * FROM task_labels ORDER BY position, name'),
      db.prepare('SELECT * FROM tasks WHERE completed_at IS NULL OR completed_at > ?1 ORDER BY position').bind(cutoff),
      db.prepare('SELECT * FROM task_completions ORDER BY completed_at DESC LIMIT 300'),
      db.prepare('SELECT * FROM app_people ORDER BY name'),
    ])
    return json({
      version: (ver.results[0] as { v: number } | undefined)?.v ?? 0,
      me: who,
      projects: projects.results.map((p) => ({ ...(p as Json), favorite: !!(p as Json).favorite, archived: !!(p as Json).archived })),
      sections: sections.results,
      labels: labels.results,
      tasks: tasks.results.map((t) => parseRow(t as Json, ['labels', 'recurrence'])),
      completions: completions.results.map((c) => parseRow(c as Json, ['closed_ids'])),
      people: people.results,
    })
  }

  const parts = path.split('/').filter(Boolean)
  const [kind, id, action] = parts
  if (!kind || (id !== undefined && !ID.test(id))) return json({ error: 'Not found' }, 404)

  const tables: Record<string, [string, Spec]> = {
    projects: ['task_projects', PROJECT],
    sections: ['task_sections', SECTION],
    labels: ['task_labels', LABEL],
    items: ['tasks', TASK],
  }

  // People: rename
  if (kind === 'people' && method === 'PATCH' && parts.length === 2) {
    const body = await readJson(req)
    if (body instanceof Response) return body
    const email = decodeURIComponent(parts[1])
    if (typeof body.name !== 'string' || !body.name.trim()) return bad('name is required')
    return commit(db, [db.prepare('UPDATE app_people SET name = ?2 WHERE email = ?1').bind(email, body.name.trim().slice(0, 60))])
  }

  if (kind === 'completions' && action === 'undo' && method === 'POST' && id) {
    const c = await db.prepare('SELECT * FROM task_completions WHERE id = ?1').bind(id).first<Json>()
    if (!c) return json({ error: 'Not found' }, 404)
    const closed = JSON.parse(c.closed_ids as string) as string[]
    const stmts = [
      db.prepare('DELETE FROM task_completions WHERE id = ?1').bind(id),
      db
        .prepare(
          `UPDATE tasks SET completed_at = NULL, due_date = COALESCE(?2, due_date), due_time = CASE WHEN ?2 IS NULL THEN due_time ELSE ?3 END,
           updated_at = ?4, updated_by = ?5 WHERE id = ?1`,
        )
        .bind(c.task_id, c.prev_due_date ?? null, c.prev_due_time ?? null, now(), who),
      ...closed.map((t) => db.prepare('UPDATE tasks SET completed_at = NULL, updated_at = ?2 WHERE id = ?1').bind(t, now())),
    ]
    return commit(db, stmts)
  }

  const entry = tables[kind]
  if (!entry) return json({ error: 'Not found' }, 404)
  const [table, spec] = entry

  if (method === 'POST' && !id) {
    const body = await readJson(req)
    if (body instanceof Response) return body
    if (typeof body.id !== 'string' || !ID.test(body.id)) return bad('id is required')
    const fields = clean(body, spec, true)
    if (typeof fields === 'string') return bad(fields)
    const extra: Json = table === 'tasks' ? { created_by: who, updated_by: who } : {}
    return commit(db, [insert(db, table, body.id, fields, extra)])
  }

  if (method === 'PATCH' && id && !action) {
    const body = await readJson(req)
    if (body instanceof Response) return body
    const fields = clean(body, spec, false)
    if (typeof fields === 'string') return bad(fields)
    if (!Object.keys(fields).length) return bad('Nothing to change')
    if (table === 'tasks' || table === 'task_projects') fields.updated_at = now()
    if (table === 'tasks') fields.updated_by = who
    const stmts = [update(db, table, id, fields)]
    // Moving a task moves its sub-tasks with it.
    if (table === 'tasks' && ('project_id' in fields || 'section_id' in fields) && !('parent_id' in fields && fields.parent_id)) {
      const ids = (await withDescendants(db, id, false)).filter((t) => t !== id)
      const move: Json = {}
      if ('project_id' in fields) move.project_id = fields.project_id
      if ('section_id' in fields) move.section_id = fields.section_id
      for (const t of ids) stmts.push(update(db, 'tasks', t, move))
    }
    return commit(db, stmts)
  }

  if (method === 'DELETE' && id && !action) {
    if (table === 'tasks') {
      const ids = await withDescendants(db, id, false)
      return commit(db, ids.map((t) => db.prepare('DELETE FROM tasks WHERE id = ?1').bind(t)))
    }
    if (table === 'task_projects') {
      return commit(db, [
        db.prepare('DELETE FROM tasks WHERE project_id = ?1').bind(id),
        db.prepare('DELETE FROM task_sections WHERE project_id = ?1').bind(id),
        db.prepare('DELETE FROM task_projects WHERE id = ?1').bind(id),
      ])
    }
    if (table === 'task_sections') {
      return commit(db, [
        db.prepare('DELETE FROM tasks WHERE section_id = ?1').bind(id),
        db.prepare('DELETE FROM task_sections WHERE id = ?1').bind(id),
      ])
    }
    // Label: take it off every task too.
    return commit(db, [
      db
        .prepare(
          `UPDATE tasks SET labels = (SELECT json_group_array(value) FROM json_each(tasks.labels) WHERE value != ?1)
           WHERE EXISTS (SELECT 1 FROM json_each(tasks.labels) WHERE value = ?1)`,
        )
        .bind(id),
      db.prepare('DELETE FROM task_labels WHERE id = ?1').bind(id),
    ])
  }

  // Complete: recurring tasks move to their next date, others close along with their open sub-tasks.
  if (table === 'tasks' && action === 'complete' && method === 'POST' && id) {
    const body = await readJson(req)
    if (body instanceof Response) return body
    const task = await db.prepare('SELECT * FROM tasks WHERE id = ?1').bind(id).first<Json>()
    if (!task) return json({ error: 'Not found' }, 404)
    if (task.completed_at) return bad('Already completed')
    const cid = typeof body.completion_id === 'string' && ID.test(body.completion_id) ? body.completion_id : crypto.randomUUID()
    const at = now()
    const next = body.next_due as { date?: unknown; time?: unknown } | undefined
    const stmts: D1PreparedStatement[] = []
    let closed: string[] = []
    if (next && typeof next.date === 'string' && DATE.test(next.date)) {
      const time = typeof next.time === 'string' && TIME.test(next.time) ? next.time : null
      stmts.push(
        db.prepare('UPDATE tasks SET due_date = ?2, due_time = ?3, updated_at = ?4, updated_by = ?5 WHERE id = ?1').bind(id, next.date, time, at, who),
      )
    } else {
      const ids = await withDescendants(db, id, true)
      closed = ids.filter((t) => t !== id)
      for (const t of ids) stmts.push(db.prepare('UPDATE tasks SET completed_at = ?2, updated_at = ?2, updated_by = ?3 WHERE id = ?1').bind(t, at, who))
    }
    stmts.push(
      insert(db, 'task_completions', cid, {
        task_id: id,
        content: task.content,
        project_id: task.project_id ?? null,
        completed_at: at,
        completed_by: who,
        prev_due_date: next ? task.due_date ?? null : null,
        prev_due_time: next ? task.due_time ?? null : null,
        closed_ids: JSON.stringify(closed),
      }),
    )
    const res = await commit(db, stmts)
    const out = (await res.json()) as Json
    return json({ ...out, completion_id: cid })
  }

  return json({ error: 'Not found' }, 404)
}
