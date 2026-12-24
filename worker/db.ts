/// <reference types="@cloudflare/workers-types" />
import { json, type Json } from './http'

/** Database helpers shared by the sections that send small changes (Tasks, Routines, House). */

/** Add a row. Adding the same id again changes nothing, so a browser may safely resend after a lost answer. */
export function insert(db: D1Database, table: string, fields: Json): D1PreparedStatement {
  const cols = Object.keys(fields)
  return db
    .prepare(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map((_, i) => `?${i + 1}`).join(', ')}) ON CONFLICT(id) DO NOTHING`)
    .bind(...Object.values(fields))
}

export function update(db: D1Database, table: string, id: string, fields: Json): D1PreparedStatement {
  const cols = Object.keys(fields)
  return db.prepare(`UPDATE ${table} SET ${cols.map((c, i) => `${c} = ?${i + 2}`).join(', ')} WHERE id = ?1`).bind(id, ...Object.values(fields))
}

type VersionTable = 'tasks_version' | 'routines_version' | 'house_version' | 'budget_version'

/** Moves a section's version on, so other open browsers know to reload. */
export const bump = (db: D1Database, table: VersionTable) => db.prepare(`UPDATE ${table} SET v = v + 1 WHERE id = 1 RETURNING v`)

export async function versionOf(db: D1Database, table: VersionTable): Promise<number> {
  return (await db.prepare(`SELECT v FROM ${table} WHERE id = 1`).first<{ v: number }>())?.v ?? 0
}

/** Run statements plus the version bump in one transaction and answer with the new version. */
export async function commit(db: D1Database, table: VersionTable, stmts: D1PreparedStatement[], extra: Json = {}): Promise<Response> {
  const res = await db.batch([...stmts, bump(db, table)])
  const v = (res[res.length - 1].results[0] as { v: number } | undefined)?.v ?? 0
  return json({ ok: true, version: v, ...extra })
}

const nameFromEmail = (email: string) => {
  const local = email.split('@')[0].replace(/[._-]+/g, ' ').replace(/\d+/g, '').trim()
  return local ? local[0].toUpperCase() + local.slice(1) : email
}

/** Everyone who opens the app is on the list of people tasks and routines can be given to. */
export async function rememberPerson(db: D1Database, who: string | null): Promise<void> {
  if (who) await db.prepare('INSERT OR IGNORE INTO app_people (email, name) VALUES (?1, ?2)').bind(who, nameFromEmail(who)).run()
}
