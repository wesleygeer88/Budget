/// <reference types="@cloudflare/workers-types" />
import { readdirSync, readFileSync } from 'node:fs'
import { getPlatformProxy } from 'wrangler'
import type { Json, ModuleApi } from './http'

/** For the server tests: a real, empty database in memory, made by running every migration. */
export async function testDb(): Promise<{ db: D1Database; close: () => Promise<void> }> {
  const proxy = await getPlatformProxy<{ DB: D1Database }>({ configPath: 'wrangler.jsonc', persist: false })
  const db = proxy.env.DB
  for (const file of readdirSync('migrations').filter((f) => f.endsWith('.sql')).sort()) await db.batch(statements(readFileSync(`migrations/${file}`, 'utf8')).map((s) => db.prepare(s)))
  return { db, close: () => proxy.dispose() }
}

/** The statements in a migration, without its comments. */
function statements(sql: string): string[] {
  return sql
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .split(/;[ \t]*(?:--[^\n]*)?(?:\n|$)/)
    .map((s) => s.trim())
    .filter(Boolean)
}

/** Calls a section's API the way the browser does. `path` is what comes after /api/<section>. */
export const caller =
  (api: ModuleApi, db: D1Database, who = 'will@example.com') =>
  async (method: string, path: string, body?: unknown): Promise<{ status: number; body: Json & Record<string, never> }> => {
    const url = new URL(`https://app.example/api/x${path}`)
    const req = new Request(url, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
    const res = await api(req, db, who, url.pathname.slice('/api/x'.length), {})
    return { status: res.status, body: (await res.json()) as Json & Record<string, never> }
  }
