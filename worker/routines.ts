/// <reference types="@cloudflare/workers-types" />
import { commit as commitTo, insert, rememberPerson, update, versionOf } from './db'
import { DATE, ID, bad, json, notFound, now, readJson, type Json, type ModuleApi } from './http'

/**
 * Routines API under /api/routines. Routines and their steps are small, so the browser keeps
 * a full copy and sends small changes. Each played run is saved once, when it ends, as one
 * routine_runs row plus one routine_run_steps row per step. Every change bumps a version
 * number that other open browsers poll. Deleting only marks a row (deleted_at), so it can be brought back.
 */

type FieldType = 'text' | 'longtext' | 'num' | 'int' | 'bool' | 'time' | 'email'
type Spec = Record<string, { type: FieldType; required?: boolean; min?: number; max?: number }>

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/

const ROUTINE: Spec = {
  name: { type: 'text', required: true },
  emoji: { type: 'text' },
  color: { type: 'text' },
  position: { type: 'num' },
  cue: { type: 'text' },
  start_time: { type: 'time' },
  days_mask: { type: 'int', min: 0, max: 127 },
  remind: { type: 'bool' },
  remind_before: { type: 'int', min: 0, max: 720 },
  auto_next: { type: 'bool' },
  owner: { type: 'email' },
  either: { type: 'bool' },
  archived: { type: 'bool' },
}
const STEP: Spec = {
  name: { type: 'text', required: true },
  emoji: { type: 'text' },
  duration_sec: { type: 'int', min: 0, max: 86400 },
  notes: { type: 'longtext' },
  position: { type: 'num' },
}
/** Columns that are NOT NULL with a default: an empty value means "back to the default". */
const DEFAULTS: Json = { emoji: '', color: 'green', cue: '', notes: '', days_mask: 0, remind: 1, remind_before: 0, auto_next: 0, either: 0, archived: 0, duration_sec: 300, position: 0 }

/** Keep only known fields, checked and converted to what SQLite stores. */
export function clean(body: Json, spec: Spec, creating: boolean): Json | string {
  const out: Json = {}
  for (const [k, { type, required, min, max }] of Object.entries(spec)) {
    if (!(k in body)) {
      if (creating && required) return `${k} is required`
      continue
    }
    const v = body[k]
    if (v === null || v === undefined || v === '') {
      if (required) return `${k} is required`
      out[k] = k in DEFAULTS ? DEFAULTS[k] : null
      continue
    }
    switch (type) {
      case 'text':
      case 'longtext':
        if (typeof v !== 'string') return `${k} must be text`
        if (required && !v.trim()) return `${k} is required`
        out[k] = v.slice(0, type === 'text' ? 200 : 5000)
        break
      case 'email':
        if (typeof v !== 'string' || !v.includes('@') || v.length > 200) return `${k} must be an email`
        out[k] = v
        break
      case 'num':
      case 'int':
        if (typeof v !== 'number' || !Number.isFinite(v)) return `${k} must be a number`
        if (type === 'int' && (Math.round(v) < (min ?? -Infinity) || Math.round(v) > (max ?? Infinity))) return `${k} is out of range`
        out[k] = type === 'int' ? Math.round(v) : v
        break
      case 'bool':
        out[k] = v ? 1 : 0
        break
      case 'time':
        if (typeof v !== 'string' || !TIME.test(v)) return `${k} must be HH:MM`
        out[k] = v
        break
    }
  }
  return out
}

const commit = (db: D1Database, stmts: D1PreparedStatement[], extra: Json = {}) => commitTo(db, 'routines_version', stmts, extra)

const bools = (r: Json) => ({ ...r, remind: !!r.remind, auto_next: !!r.auto_next, either: !!r.either, archived: !!r.archived })

const daysAgo = (n: number) => new Date(Date.now() - n * 86400000).toISOString()
/** How long a deleted routine is listed under Recently deleted. */
const DELETED_DAYS = 30

/** Where each kind of thing is kept. */
const TABLES = new Map([['routines', 'routines'], ['steps', 'routine_steps'], ['runs', 'routine_runs'], ['breaks', 'routine_breaks']])

const secs = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(86400, Math.round(v))) : 0)

/** What's wrong with a break's first and last day, if anything. */
const badDays = (from: unknown, to: unknown) =>
  typeof from !== 'string' || typeof to !== 'string' || !DATE.test(from) || !DATE.test(to) ? 'from_date and to_date must be YYYY-MM-DD' : to < from ? 'A break ends on or after its first day' : null

/** Check a finished run sent by the browser and turn it into rows. */
export function parseRun(body: Json): { run: Json; steps: Json[] } | string {
  const { id, routine_id, local_date, started_at, finished_at, status } = body
  if (typeof id !== 'string' || !ID.test(id)) return 'id is required'
  if (routine_id !== null && (typeof routine_id !== 'string' || !ID.test(routine_id))) return 'routine_id is not a valid id'
  if (typeof local_date !== 'string' || !DATE.test(local_date)) return 'local_date must be YYYY-MM-DD'
  if (typeof started_at !== 'string' || !ISO.test(started_at)) return 'started_at must be an ISO time'
  if (typeof finished_at !== 'string' || !ISO.test(finished_at)) return 'finished_at must be an ISO time'
  if (status !== 'done' && status !== 'partial') return 'status must be done or partial'
  if (!Array.isArray(body.steps) || body.steps.length > 200) return 'steps must be a list'
  const steps: Json[] = []
  for (const [i, s] of (body.steps as Json[]).entries()) {
    if (!s || typeof s !== 'object') return 'each step must be an object'
    if (typeof s.id !== 'string' || !ID.test(s.id)) return 'each step needs an id'
    if (s.step_id != null && (typeof s.step_id !== 'string' || !ID.test(s.step_id))) return 'step_id is not a valid id'
    if (typeof s.name !== 'string' || !s.name.trim()) return 'each step needs a name'
    if (!['done', 'skipped', 'not_reached'].includes(s.outcome as string)) return 'outcome must be done, skipped or not_reached'
    steps.push({
      id: s.id,
      run_id: id,
      step_id: s.step_id ?? null,
      name: s.name.slice(0, 200),
      emoji: typeof s.emoji === 'string' ? s.emoji.slice(0, 20) : '',
      position: i,
      planned_sec: secs(s.planned_sec),
      actual_sec: s.outcome === 'not_reached' ? 0 : secs(s.actual_sec),
      outcome: s.outcome,
      postponed: s.postponed ? 1 : 0,
    })
  }
  const run: Json = {
    id,
    routine_id: routine_id ?? null,
    routine_name: typeof body.routine_name === 'string' && body.routine_name.trim() ? body.routine_name.slice(0, 200) : 'Routine',
    routine_emoji: typeof body.routine_emoji === 'string' ? body.routine_emoji.slice(0, 20) : '',
    local_date,
    started_at,
    finished_at,
    status,
    planned_sec: steps.reduce((a, s) => a + (s.planned_sec as number), 0),
    actual_sec: steps.reduce((a, s) => a + (s.actual_sec as number), 0),
    steps_done: steps.filter((s) => s.outcome === 'done').length,
    steps_skipped: steps.filter((s) => s.outcome === 'skipped').length,
    steps_total: steps.length,
  }
  return { run, steps }
}

export const routinesApi: ModuleApi = async (req, db, who, path) => {
  const method = req.method

  if (path === '/version' && method === 'GET') return json({ version: await versionOf(db, 'routines_version') })

  if (path === '' && method === 'GET') {
    await rememberPerson(db, who)
    const [ver, routines, steps, runs, stats, people, deleted, breaks] = await db.batch([
      db.prepare('SELECT v FROM routines_version WHERE id = 1'),
      db.prepare('SELECT * FROM routines WHERE deleted_at IS NULL ORDER BY position, created_at'),
      db.prepare('SELECT * FROM routine_steps WHERE deleted_at IS NULL AND routine_id IN (SELECT id FROM routines WHERE deleted_at IS NULL) ORDER BY routine_id, position'),
      db.prepare('SELECT * FROM routine_runs WHERE deleted_at IS NULL AND local_date >= ?1 ORDER BY started_at DESC').bind(daysAgo(400).slice(0, 10)),
      db
        .prepare(
          `SELECT s.step_id, COUNT(*) AS times, SUM(s.outcome = 'skipped') AS skipped,
                  CAST(ROUND(AVG(CASE WHEN s.outcome = 'done' THEN s.actual_sec END)) AS INTEGER) AS avg_sec,
                  MIN(CASE WHEN s.outcome = 'done' THEN s.actual_sec END) AS best_sec
           FROM routine_run_steps s JOIN routine_runs r ON r.id = s.run_id
           WHERE s.step_id IS NOT NULL AND s.outcome != 'not_reached' AND r.deleted_at IS NULL AND r.local_date >= ?1
           GROUP BY s.step_id`,
        )
        .bind(daysAgo(90).slice(0, 10)),
      db.prepare('SELECT * FROM app_people ORDER BY name'),
      db.prepare('SELECT id, name, emoji, deleted_at FROM routines WHERE deleted_at >= ?1 ORDER BY deleted_at DESC').bind(daysAgo(DELETED_DAYS)),
      db.prepare('SELECT id, routine_id, who, from_date, to_date FROM routine_breaks WHERE deleted_at IS NULL AND to_date >= ?1 ORDER BY from_date').bind(daysAgo(400).slice(0, 10)),
    ])
    // Past runs of a deleted routine stay in the history, on their own.
    const shown = new Set(routines.results.map((r) => (r as Json).id))
    return json({
      version: (ver.results[0] as { v: number } | undefined)?.v ?? 0,
      me: who,
      routines: routines.results.map((r) => bools(r as Json)),
      steps: steps.results,
      runs: (runs.results as Json[]).map((r) => (shown.has(r.routine_id) ? r : { ...r, routine_id: null })),
      stepStats: stats.results,
      people: people.results,
      deleted: deleted.results,
      breaks: breaks.results,
    })
  }

  const [kind, id, action, ...rest] = path.split('/').filter(Boolean)
  if (!kind || rest.length || (id !== undefined && !ID.test(id))) return notFound()

  const table = TABLES.get(kind)
  if (!table) return notFound()
  // Bring back something deleted: a routine with its steps and history, a step in its old place, or a past run.
  if (action !== undefined) {
    if (action !== 'restore' || method !== 'POST') return notFound()
    return commit(db, [db.prepare(`UPDATE ${table} SET deleted_at = NULL WHERE id = ?1`).bind(id)])
  }
  if (method === 'DELETE' && id) return commit(db, [db.prepare(`UPDATE ${table} SET deleted_at = ?2 WHERE id = ?1 AND deleted_at IS NULL`).bind(id, now())])

  if (kind === 'routines') {
    if (method === 'POST' && !id) {
      const body = await readJson(req)
      if (body instanceof Response) return body
      if (typeof body.id !== 'string' || !ID.test(body.id)) return bad('id is required')
      const fields = clean(body, ROUTINE, true)
      if (typeof fields === 'string') return bad(fields)
      const stmts = [insert(db, 'routines', { id: body.id, ...fields, created_by: who })]
      // A new routine can come with its steps (from a template or a copy).
      const steps = Array.isArray(body.steps) ? (body.steps as Json[]) : []
      if (steps.length > 200) return bad('Too many steps')
      for (const s of steps) {
        if (!s || typeof s.id !== 'string' || !ID.test(s.id)) return bad('each step needs an id')
        const f = clean(s, STEP, true)
        if (typeof f === 'string') return bad(f)
        stmts.push(insert(db, 'routine_steps', { id: s.id, routine_id: body.id, ...f }))
      }
      return commit(db, stmts)
    }
    if (method === 'PATCH' && id) {
      const body = await readJson(req)
      if (body instanceof Response) return body
      const fields = clean(body, ROUTINE, false)
      if (typeof fields === 'string') return bad(fields)
      if (!Object.keys(fields).length) return bad('Nothing to change')
      return commit(db, [update(db, 'routines', id, { ...fields, updated_at: now() })])
    }
  }

  if (kind === 'steps') {
    if (method === 'POST' && !id) {
      const body = await readJson(req)
      if (body instanceof Response) return body
      if (typeof body.id !== 'string' || !ID.test(body.id)) return bad('id is required')
      if (typeof body.routine_id !== 'string' || !ID.test(body.routine_id)) return bad('routine_id is required')
      const fields = clean(body, STEP, true)
      if (typeof fields === 'string') return bad(fields)
      return commit(db, [
        insert(db, 'routine_steps', { id: body.id, routine_id: body.routine_id, ...fields }),
        db.prepare('UPDATE routines SET updated_at = ?2 WHERE id = ?1').bind(body.routine_id, now()),
      ])
    }
    if (method === 'PATCH' && id) {
      const body = await readJson(req)
      if (body instanceof Response) return body
      const fields = clean(body, STEP, false)
      if (typeof fields === 'string') return bad(fields)
      if (!Object.keys(fields).length) return bad('Nothing to change')
      return commit(db, [update(db, 'routine_steps', id, fields)])
    }
  }

  // Days off for the signed-in person: one break per routine, several routines at once.
  if (kind === 'breaks') {
    if (method === 'POST' && !id) {
      const body = await readJson(req)
      if (body instanceof Response) return body
      const list = Array.isArray(body.breaks) ? (body.breaks as Json[]) : []
      if (!list.length || list.length > 200) return bad('breaks must be a list')
      for (const b of list) {
        if (!b || typeof b.id !== 'string' || !ID.test(b.id)) return bad('each break needs an id')
        if (typeof b.routine_id !== 'string' || !ID.test(b.routine_id)) return bad('each break needs a routine_id')
        const wrong = badDays(b.from_date, b.to_date)
        if (wrong) return bad(wrong)
      }
      return commit(db, list.map(({ id, routine_id, from_date, to_date }) => insert(db, 'routine_breaks', { id, routine_id, who, from_date, to_date })))
    }
    // Come back sooner, or stay away longer.
    if (method === 'PATCH' && id) {
      const body = await readJson(req)
      if (body instanceof Response) return body
      const was = await db.prepare('SELECT from_date FROM routine_breaks WHERE id = ?1').bind(id).first<{ from_date: string }>()
      if (!was) return notFound()
      const wrong = badDays(was.from_date, body.to_date)
      return wrong ? bad(wrong) : commit(db, [update(db, 'routine_breaks', id, { to_date: body.to_date })])
    }
  }

  if (kind === 'runs') {
    if (method === 'POST' && !id) {
      const body = await readJson(req)
      if (body instanceof Response) return body
      const parsed = parseRun(body)
      if (typeof parsed === 'string') return bad(parsed)
      const { run, steps } = parsed
      if (run.routine_id) {
        const exists = await db.prepare('SELECT 1 FROM routines WHERE id = ?1').bind(run.routine_id).first()
        if (!exists) run.routine_id = null
      }
      // A step the server doesn't know (its save was refused, say) loses its link instead of failing the whole run.
      const found = await db
        .prepare('SELECT id FROM routine_steps WHERE id IN (SELECT value FROM json_each(?1))')
        .bind(JSON.stringify(steps.map((s) => s.step_id).filter(Boolean)))
        .all<{ id: string }>()
      const known = new Set(found.results.map((r) => r.id))
      for (const s of steps) if (!known.has(s.step_id as string)) s.step_id = null
      return commit(db, [insert(db, 'routine_runs', { ...run, run_by: who }), ...steps.map((s) => insert(db, 'routine_run_steps', s))], { run: { ...run, run_by: who } })
    }
    if (method === 'GET' && id) {
      const [run, steps] = await db.batch([
        db.prepare('SELECT * FROM routine_runs WHERE id = ?1').bind(id),
        db.prepare('SELECT * FROM routine_run_steps WHERE run_id = ?1 ORDER BY position').bind(id),
      ])
      if (!run.results.length) return notFound()
      return json({ run: run.results[0], steps: steps.results })
    }
  }

  return notFound()
}
