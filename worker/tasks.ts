/// <reference types="@cloudflare/workers-types" />
import { bump, commit as commitTo, insert, rememberPerson, update, versionOf } from './db'
import { bad, DATE, ID, json, notFound, now, readJson, TIME, type Json, type ModuleApi } from './http'

/**
 * Tasks API under /api/tasks. The browser keeps a full copy of the open tasks and
 * sends small changes; every change bumps a version number that other open browsers poll.
 */

type FieldType = 'text' | 'longtext' | 'num' | 'int' | 'bool' | 'date' | 'time' | 'json' | 'ref'
type Spec = Record<string, { type: FieldType; required?: boolean }>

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

const commit = (db: D1Database, stmts: D1PreparedStatement[], extra: Json = {}) => commitTo(db, 'tasks_version', stmts, extra)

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

export const tasksApi: ModuleApi = async (req, db, who, path) => {
  const method = req.method

  if (path === '/version' && method === 'GET') return json({ version: await versionOf(db, 'tasks_version') })

  if (path === '' && method === 'GET') {
    await rememberPerson(db, who)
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

  // Rename a person. The address holds their email, which isn't an id.
  if (parts[0] === 'people' && parts.length === 2 && method === 'PATCH') {
    const body = await readJson(req)
    if (body instanceof Response) return body
    if (typeof body.name !== 'string' || !body.name.trim()) return bad('name is required')
    return commit(db, [db.prepare('UPDATE app_people SET name = ?2 WHERE email = ?1').bind(decodeURIComponent(parts[1]), body.name.trim().slice(0, 60))])
  }

  const [kind, id, action] = parts
  if (!kind || (id !== undefined && !ID.test(id))) return notFound()

  const tables: Record<string, [string, Spec]> = {
    projects: ['task_projects', PROJECT],
    sections: ['task_sections', SECTION],
    labels: ['task_labels', LABEL],
    items: ['tasks', TASK],
  }

  if (kind === 'completions' && action === 'undo' && method === 'POST' && id) {
    const c = await db.prepare('SELECT * FROM task_completions WHERE id = ?1').bind(id).first<Json>()
    // Already undone: by the other person, or by a first try the browser never heard back from.
    if (!c) return commit(db, [])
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
  if (!entry) return notFound()
  const [table, spec] = entry

  if (method === 'POST' && !id) {
    const body = await readJson(req)
    if (body instanceof Response) return body
    if (typeof body.id !== 'string' || !ID.test(body.id)) return bad('id is required')
    const fields = clean(body, spec, true)
    if (typeof fields === 'string') return bad(fields)
    const extra: Json = table === 'tasks' ? { created_by: who, updated_by: who } : {}
    return commit(db, [insert(db, table, { id: body.id, ...fields, ...extra })])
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
    const cid = typeof body.completion_id === 'string' && ID.test(body.completion_id) ? body.completion_id : crypto.randomUUID()
    // The same completion sent again changes nothing.
    if (await db.prepare('SELECT 1 FROM task_completions WHERE id = ?1').bind(cid).first()) return commit(db, [], { completion_id: cid })
    const task = await db.prepare('SELECT * FROM tasks WHERE id = ?1').bind(id).first<Json>()
    if (!task) return notFound()
    if (task.completed_at) return bad('Already completed')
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
      insert(db, 'task_completions', {
        id: cid,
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
    return commit(db, stmts, { completion_id: cid })
  }

  return notFound()
}
