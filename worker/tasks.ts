/// <reference types="@cloudflare/workers-types" />
import { commit as commitTo, insert, rememberPerson, update, versionOf } from './db'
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
  parent_id: { type: 'ref' },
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
  favorite: { type: 'bool' },
}
const FILTER: Spec = { ...LABEL, query: { type: 'text', required: true } }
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
  deadline: { type: 'date' },
  labels: { type: 'json' },
  assignee: { type: 'text' },
}
const COMMENT: Spec = {
  task_id: { type: 'ref', required: true },
  text: { type: 'longtext', required: true },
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

function parseRow(row: unknown, jsonCols: string[]): Json {
  const r = { ...(row as Json) }
  for (const c of jsonCols) if (typeof r[c] === 'string') r[c] = JSON.parse(r[c] as string)
  return r
}
/** SQLite keeps yes and no as 1 and 0. */
const flags = (row: unknown): Json => {
  const r = { ...(row as Json) }
  for (const c of ['favorite', 'archived']) if (c in r) r[c] = !!r[c]
  return r
}

/** A deadline keeps its distance to the date when a repeating task moves to another one (?2), and back again on undo. */
const MOVE_DEADLINE = "deadline = CASE WHEN deadline IS NULL OR due_date IS NULL OR ?2 IS NULL THEN deadline ELSE date(deadline, CAST(julianday(?2) - julianday(due_date) AS INTEGER) || ' days') END"

const commit = (db: D1Database, stmts: D1PreparedStatement[], extra: Json = {}) => commitTo(db, 'tasks_version', stmts, extra)

/** A task and all its sub-tasks, any depth. */
export async function withDescendants(db: D1Database, id: string, openOnly: boolean): Promise<string[]> {
  const rows = await db
    .prepare(
      `WITH RECURSIVE t(id) AS (
         SELECT ?1 UNION
         SELECT tasks.id FROM tasks JOIN t ON tasks.parent_id = t.id WHERE tasks.deletion_id IS NULL ${openOnly ? 'AND tasks.completed_at IS NULL' : ''}
       )
       SELECT id FROM t`,
    )
    .bind(id)
    .all<{ id: string }>()
  return rows.results.map((r) => r.id)
}

/**
 * The other person can have deleted the project, section or task this one is going into, or finished that task. Then it
 * goes where there still is a place, in the end Inbox, instead of disappearing along with it.
 */
async function whereThereIsRoom(db: D1Database, fields: Json): Promise<Json> {
  const gone = async (table: string, id: unknown, how = 'deletion_id IS NOT NULL') =>
    typeof id === 'string' && !!(await db.prepare(`SELECT 1 FROM ${table} WHERE id = ?1 AND (${how})`).bind(id).first())
  const out = { ...fields }
  if (await gone('task_projects', out.project_id)) Object.assign(out, { project_id: null, section_id: null, parent_id: null })
  if (await gone('task_sections', out.section_id)) out.section_id = null
  if (await gone('tasks', out.parent_id, 'deletion_id IS NOT NULL OR completed_at IS NOT NULL')) out.parent_id = null
  return out
}

/** Opens finished tasks again. What was finished along with them stays done. */
const reopen = (db: D1Database, ids: string[], who: string | null) =>
  ids.flatMap((id) => [
    // A repeating task also has the earlier times it was done; those stay.
    db.prepare('DELETE FROM task_completions WHERE task_id = ?1 AND completed_at = (SELECT completed_at FROM tasks WHERE id = ?1)').bind(id),
    db.prepare('UPDATE tasks SET completed_at = NULL, updated_at = ?2, updated_by = ?3 WHERE id = ?1 AND completed_at IS NOT NULL').bind(id, now(), who),
  ])

/** The finished tasks this one is in, any depth. When it opens again they do too, or it wouldn't be anywhere. */
async function finishedAround(db: D1Database, id: unknown): Promise<string[]> {
  const rows = await db
    .prepare(
      `WITH RECURSIVE up(id) AS (
         SELECT parent_id FROM tasks WHERE id = ?1 UNION
         SELECT tasks.parent_id FROM tasks JOIN up ON tasks.id = up.id
       )
       SELECT id FROM tasks WHERE id IN (SELECT id FROM up) AND completed_at IS NOT NULL`,
    )
    .bind(id)
    .all<{ id: string }>()
  return rows.results.map((r) => r.id)
}

/** What each person can set for themselves, and what counts until they do. */
const SETTINGS: Record<string, { usual: number; max: number; orNot?: boolean }> = {
  daily_goal: { usual: 5, max: 200 },
  weekly_goal: { usual: 25, max: 1000 },
  days_off: { usual: 65, max: 127 },
  remind_before: { usual: 0, max: 10080, orNot: true },
}
const wholeUpTo = (v: unknown, max: number) => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max
const WHEN = /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/

/** How long something deleted is listed under Recently deleted. */
const DELETED_DAYS = 30
/** How many completed tasks the Completed page gets at a time. */
const COMPLETED_PAGE = 300
const daysAgo = (n: number) => new Date(Date.now() - n * 86400000).toISOString()

const KIND_OF: Record<string, 'task' | 'section' | 'project'> = { tasks: 'task', task_sections: 'section', task_projects: 'project' }

/**
 * Delete a task with its sub-tasks, or a section or project with its tasks. Everything that goes is marked with the same
 * id. Several tasks deleted together share one; `name` is what that's called then.
 */
export async function deleteStatements(db: D1Database, table: string, id: string, deletion: string, who: string | null, name?: string): Promise<D1PreparedStatement[]> {
  const row = await db.prepare(`SELECT * FROM ${table} WHERE id = ?1 AND deletion_id IS NULL`).bind(id).first<Json>()
  if (!row) return []
  const mark = (t: string, where: string, ...more: unknown[]) => db.prepare(`UPDATE ${t} SET deletion_id = ?1 WHERE deletion_id IS NULL AND ${where}`).bind(deletion, ...more)
  const stmts = [
    db
      .prepare('INSERT INTO task_deletions (id, kind, name, deleted_by) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(id) DO NOTHING')
      .bind(deletion, KIND_OF[table], name ?? ((row.content ?? row.name) as string), who),
  ]
  if (table === 'tasks') stmts.push(mark('tasks', 'id IN (SELECT value FROM json_each(?2))', JSON.stringify(await withDescendants(db, id, false))))
  if (table === 'task_sections') stmts.push(mark('tasks', 'section_id = ?2', id), mark('task_sections', 'id = ?2', id))
  if (table === 'task_projects') stmts.push(mark('tasks', 'project_id = ?2', id), mark('task_sections', 'project_id = ?2', id), mark('task_projects', 'id = ?2', id))
  return stmts
}

/** Bring back everything that went in one delete. What it was in may be gone meanwhile; then it lands in the Inbox. */
export function restoreStatements(db: D1Database, deletion: string): D1PreparedStatement[] {
  const gone = (t: string) => `(SELECT id FROM ${t} WHERE deletion_id IS NOT NULL AND deletion_id != ?1)`
  return [
    db.prepare(`UPDATE tasks SET project_id = NULL, section_id = NULL WHERE deletion_id = ?1 AND project_id IN ${gone('task_projects')}`).bind(deletion),
    db.prepare(`UPDATE tasks SET section_id = NULL WHERE deletion_id = ?1 AND section_id IN ${gone('task_sections')}`).bind(deletion),
    db.prepare(`UPDATE tasks SET parent_id = NULL WHERE deletion_id = ?1 AND parent_id IN ${gone('tasks')}`).bind(deletion),
    db.prepare(`UPDATE task_sections SET deletion_id = NULL WHERE deletion_id = ?1 AND (project_id IS NULL OR project_id NOT IN ${gone('task_projects')})`).bind(deletion),
    ...['tasks', 'task_projects'].map((t) => db.prepare(`UPDATE ${t} SET deletion_id = NULL WHERE deletion_id = ?1`).bind(deletion)),
    db.prepare('DELETE FROM task_deletions WHERE id = ?1').bind(deletion),
  ]
}

export const tasksApi: ModuleApi = async (req, db, who, path) => {
  const method = req.method

  if (path === '/version' && method === 'GET') return json({ version: await versionOf(db, 'tasks_version') })

  if (path === '' && method === 'GET') {
    await rememberPerson(db, who)
    const [ver, projects, sections, labels, tasks, completions, people, deletions, comments, filters, views, settings, reminders] = await db.batch([
      db.prepare('SELECT v FROM tasks_version WHERE id = 1'),
      db.prepare('SELECT * FROM task_projects WHERE deletion_id IS NULL ORDER BY position'),
      db.prepare('SELECT * FROM task_sections WHERE deletion_id IS NULL ORDER BY position'),
      db.prepare('SELECT * FROM task_labels ORDER BY position, name'),
      db.prepare('SELECT * FROM tasks WHERE deletion_id IS NULL AND (completed_at IS NULL OR completed_at > ?1) ORDER BY position').bind(daysAgo(30)),
      db.prepare(`SELECT * FROM task_completions ORDER BY completed_at DESC LIMIT ${COMPLETED_PAGE}`),
      db.prepare('SELECT * FROM app_people ORDER BY name'),
      db.prepare('SELECT * FROM task_deletions WHERE deleted_at > ?1 ORDER BY deleted_at DESC LIMIT 100').bind(daysAgo(DELETED_DAYS)),
      db
        .prepare(
          `SELECT c.id, c.task_id, c.text, c.created_by, c.created_at, c.edited_at FROM task_comments c JOIN tasks t ON t.id = c.task_id
           WHERE c.deleted_at IS NULL AND t.deletion_id IS NULL AND (t.completed_at IS NULL OR t.completed_at > ?1) ORDER BY c.created_at`,
        )
        .bind(daysAgo(30)),
      db.prepare('SELECT * FROM task_filters ORDER BY position, name'),
      db.prepare('SELECT view, options FROM task_views WHERE who = ?1').bind(who ?? ''),
      db.prepare('SELECT daily_goal, weekly_goal, days_off, remind_before FROM task_settings WHERE who = ?1').bind(who ?? ''),
      db
        .prepare(
          `SELECT r.id, r.task_id, r.minutes, r.at FROM task_reminders r JOIN tasks t ON t.id = r.task_id
           WHERE r.who = ?1 AND r.deleted_at IS NULL AND t.deletion_id IS NULL AND (t.completed_at IS NULL OR t.completed_at > ?2) ORDER BY r.created_at`,
        )
        .bind(who ?? '', daysAgo(30)),
    ])
    return json({
      version: (ver.results[0] as { v: number } | undefined)?.v ?? 0,
      me: who,
      projects: projects.results.map(flags),
      sections: sections.results,
      labels: labels.results.map(flags),
      filters: filters.results.map(flags),
      tasks: tasks.results.map((t) => parseRow(t, ['labels', 'recurrence'])),
      completions: completions.results.map((c) => parseRow(c, ['closed_ids', 'reopened'])),
      people: people.results,
      deletions: deletions.results,
      comments: comments.results,
      views: Object.fromEntries((views.results as { view: string; options: string }[]).map((v) => [v.view, JSON.parse(v.options)])),
      settings: { ...Object.fromEntries(Object.entries(SETTINGS).map(([k, s]) => [k, s.usual])), ...(settings.results[0] as Json | undefined) },
      reminders: reminders.results,
    })
  }

  // What this person finished in the last year or so, for goals, streaks and charts: [minute it was done, project, how many].
  if (path === '/productivity' && method === 'GET') {
    const done = await db
      .prepare(
        `SELECT substr(completed_at, 1, 16) || 'Z' AS at, project_id, COUNT(*) AS n FROM task_completions
         WHERE completed_by IS ?1 AND completed_at > ?2 GROUP BY 1, 2 ORDER BY 1`,
      )
      .bind(who, daysAgo(400))
      .all<{ at: string; project_id: string | null; n: number }>()
    return json({ done: done.results.map((d) => [d.at, d.project_id, d.n]) })
  }

  const parts = path.split('/').filter(Boolean)

  // Rename a person. The address holds their email, which isn't an id.
  if (parts[0] === 'people' && parts.length === 2 && method === 'PATCH') {
    const body = await readJson(req)
    if (body instanceof Response) return body
    if (typeof body.name !== 'string' || !body.name.trim()) return bad('name is required')
    return commit(db, [db.prepare('UPDATE app_people SET name = ?2 WHERE email = ?1').bind(decodeURIComponent(parts[1]), body.name.trim().slice(0, 60))])
  }

  // How this person likes to see a list. Nothing chosen (null) goes back to normal.
  if (parts[0] === 'views' && parts.length === 1 && method === 'POST') {
    const body = await readJson(req)
    if (body instanceof Response) return body
    if (typeof body.view !== 'string' || !body.view || body.view.length > 120) return bad('view is required')
    const options = body.options === null ? null : JSON.stringify(body.options)
    if (options === undefined || (options && options.length > 1000)) return bad('options are required')
    const stmt = options
      ? db.prepare('INSERT INTO task_views (who, view, options) VALUES (?1, ?2, ?3) ON CONFLICT(who, view) DO UPDATE SET options = ?3').bind(who ?? '', body.view, options)
      : db.prepare('DELETE FROM task_views WHERE who = ?1 AND view = ?2').bind(who ?? '', body.view)
    return commit(db, [stmt])
  }

  // Goals and the usual reminder of the signed-in person.
  if (parts[0] === 'settings' && parts.length === 1 && method === 'POST') {
    const body = await readJson(req)
    if (body instanceof Response) return body
    const set = Object.entries(SETTINGS).filter(([k]) => k in body)
    if (!set.length) return bad('Nothing to change')
    for (const [k, { max, orNot }] of set) if (!(orNot && body[k] === null) && !wholeUpTo(body[k], max)) return bad(`${k} must be a whole number up to ${max}`)
    const cols = set.map(([k]) => k)
    return commit(db, [
      db
        .prepare(
          `INSERT INTO task_settings (who, ${cols.join(', ')}) VALUES (?1, ${cols.map((_, i) => `?${i + 2}`).join(', ')})
           ON CONFLICT(who) DO UPDATE SET ${cols.map((c, i) => `${c} = ?${i + 2}`).join(', ')}`,
        )
        .bind(who ?? '', ...cols.map((c) => body[c])),
    ])
  }

  const [kind, id, action] = parts
  if (!kind || (id !== undefined && !ID.test(id))) return notFound()

  const tables: Record<string, [string, Spec]> = {
    projects: ['task_projects', PROJECT],
    sections: ['task_sections', SECTION],
    labels: ['task_labels', LABEL],
    filters: ['task_filters', FILTER],
    items: ['tasks', TASK],
    comments: ['task_comments', COMMENT],
  }

  if (kind === 'completions' && action === 'undo' && method === 'POST' && id) {
    const c = await db.prepare('SELECT * FROM task_completions WHERE id = ?1').bind(id).first<Json>()
    // Already undone: by the other person, or by a first try the browser never heard back from.
    if (!c) return commit(db, [])
    const closed = JSON.parse(c.closed_ids as string) as string[]
    const reopened = JSON.parse(c.reopened as string) as [string, string][]
    const stmts = [
      db.prepare('DELETE FROM task_completions WHERE id = ?1').bind(id),
      db
        .prepare(
          `UPDATE tasks SET completed_at = NULL, due_date = COALESCE(?2, due_date), due_time = CASE WHEN ?2 IS NULL THEN due_time ELSE ?3 END,
           updated_at = ?4, updated_by = ?5, ${MOVE_DEADLINE} WHERE id = ?1`,
        )
        .bind(c.task_id, c.prev_due_date ?? null, c.prev_due_time ?? null, now(), who),
      ...closed.map((t) => db.prepare('UPDATE tasks SET completed_at = NULL, updated_at = ?2 WHERE id = ?1').bind(t, now())),
      ...reopened.map(([t, at]) => db.prepare('UPDATE tasks SET completed_at = ?2, updated_at = ?3 WHERE id = ?1 AND completed_at IS NULL').bind(t, at, now())),
      ...reopen(db, await finishedAround(db, c.task_id), who),
    ]
    return commit(db, stmts)
  }

  // The next ones on Completed, older than the ones it has.
  if (kind === 'completions' && !id && method === 'GET') {
    const before = new URL(req.url).searchParams.get('before') ?? ''
    const older = await db.prepare(`SELECT * FROM task_completions WHERE completed_at < ?1 ORDER BY completed_at DESC LIMIT ${COMPLETED_PAGE}`).bind(before).all()
    return json({ completions: older.results.map((c) => parseRow(c, ['closed_ids', 'reopened'])) })
  }

  // Reminders are only for the person who sets them.
  if (kind === 'reminders') {
    if (method === 'POST' && !id) {
      const body = await readJson(req)
      if (body instanceof Response) return body
      if (typeof body.id !== 'string' || !ID.test(body.id)) return bad('id is required')
      if (typeof body.task_id !== 'string' || !ID.test(body.task_id)) return bad('task_id is required')
      const minutes = body.minutes ?? null
      const at = body.at ?? null
      if ((minutes === null) === (at === null)) return bad('minutes or at is required')
      if (minutes !== null && !wholeUpTo(minutes, 40320)) return bad('minutes must be a whole number up to 40320')
      if (at !== null && (typeof at !== 'string' || !WHEN.test(at))) return bad('at must be YYYY-MM-DDTHH:MM')
      return commit(db, [insert(db, 'task_reminders', { id: body.id, task_id: body.task_id, who: who ?? '', minutes, at })])
    }
    if (id && ((method === 'DELETE' && !action) || (method === 'POST' && action === 'restore')))
      return commit(db, [db.prepare('UPDATE task_reminders SET deleted_at = ?2 WHERE id = ?1').bind(id, action ? null : now())])
    return notFound()
  }

  if (kind === 'deletions' && action === 'undo' && method === 'POST' && id) return commit(db, restoreStatements(db, id))

  const entry = tables[kind]
  if (!entry) return notFound()
  const [table, spec] = entry

  if (method === 'POST' && !id) {
    const body = await readJson(req)
    if (body instanceof Response) return body
    if (typeof body.id !== 'string' || !ID.test(body.id)) return bad('id is required')
    const given = clean(body, spec, true)
    if (typeof given === 'string') return bad(given)
    const fields = table === 'tasks' ? await whereThereIsRoom(db, given) : given
    const extra: Json = table === 'tasks' ? { created_by: who, updated_by: who } : table === 'task_comments' ? { created_by: who } : {}
    return commit(db, [insert(db, table, { id: body.id, ...fields, ...extra })])
  }

  if (method === 'PATCH' && id && !action) {
    const body = await readJson(req)
    if (body instanceof Response) return body
    const given = clean(body, spec, false)
    if (typeof given === 'string') return bad(given)
    if (!Object.keys(given).length) return bad('Nothing to change')
    const fields = table === 'tasks' ? await whereThereIsRoom(db, given) : given
    if (table === 'tasks' || table === 'task_projects') fields.updated_at = now()
    if (table === 'tasks') fields.updated_by = who
    if (table === 'task_comments') fields.edited_at = now()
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

  if (table === 'task_comments' && id && ((method === 'DELETE' && !action) || (method === 'POST' && action === 'restore')))
    return commit(db, [db.prepare('UPDATE task_comments SET deleted_at = ?2 WHERE id = ?1').bind(id, action ? null : now())])

  if (table === 'task_filters' && method === 'DELETE' && id && !action) return commit(db, [db.prepare('DELETE FROM task_filters WHERE id = ?1').bind(id)])

  // Label: take it off every task too.
  if (table === 'task_labels' && method === 'DELETE' && id && !action) {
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

  // Delete a task, section or project; the browser picks the id to undo it with. (A plain DELETE is from an app opened before undo existed.)
  if (KIND_OF[table] && id && ((action === 'delete' && method === 'POST') || (!action && method === 'DELETE'))) {
    const body = method === 'POST' ? await readJson(req) : {}
    if (body instanceof Response) return body
    const deletion = typeof body.deletion_id === 'string' && ID.test(body.deletion_id) ? body.deletion_id : crypto.randomUUID()
    const name = typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 200) : undefined
    return commit(db, await deleteStatements(db, table, id, deletion, who, name), { deletion_id: deletion })
  }

  // One that was finished along with the task it's in opens again by itself.
  if (table === 'tasks' && action === 'reopen' && method === 'POST' && id) return commit(db, reopen(db, [id, ...(await finishedAround(db, id))], who))

  // Complete: a repeating task moves to its next date and its checked-off sub-tasks open again; others close along with
  // their open sub-tasks.
  if (table === 'tasks' && action === 'complete' && method === 'POST' && id) {
    const body = await readJson(req)
    if (body instanceof Response) return body
    const cid = typeof body.completion_id === 'string' && ID.test(body.completion_id) ? body.completion_id : crypto.randomUUID()
    // The same completion sent again changes nothing.
    if (await db.prepare('SELECT 1 FROM task_completions WHERE id = ?1').bind(cid).first()) return commit(db, [], { completion_id: cid })
    const task = await db.prepare('SELECT * FROM tasks WHERE id = ?1 AND deletion_id IS NULL').bind(id).first<Json>()
    if (!task) return notFound()
    if (task.completed_at) return bad('Already completed')
    const at = now()
    const next = body.next_due as { date?: unknown; time?: unknown } | undefined
    const stmts: D1PreparedStatement[] = []
    let closed: string[] = []
    let reopened: [string, string][] = []
    if (next && typeof next.date === 'string' && DATE.test(next.date)) {
      const time = typeof next.time === 'string' && TIME.test(next.time) ? next.time : null
      stmts.push(
        db.prepare(`UPDATE tasks SET due_date = ?2, due_time = ?3, updated_at = ?4, updated_by = ?5, ${MOVE_DEADLINE} WHERE id = ?1`).bind(id, next.date, time, at, who),
      )
      const inside = JSON.stringify((await withDescendants(db, id, false)).filter((t) => t !== id))
      const done = await db
        .prepare('SELECT id, completed_at FROM tasks WHERE completed_at IS NOT NULL AND id IN (SELECT value FROM json_each(?1))')
        .bind(inside)
        .all<{ id: string; completed_at: string }>()
      reopened = done.results.map((t) => [t.id, t.completed_at])
      if (reopened.length)
        stmts.push(db.prepare('UPDATE tasks SET completed_at = NULL, updated_at = ?2 WHERE id IN (SELECT value FROM json_each(?1))').bind(JSON.stringify(reopened.map(([t]) => t)), at))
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
        reopened: JSON.stringify(reopened),
      }),
    )
    return commit(db, stmts, { completion_id: cid })
  }

  return notFound()
}
