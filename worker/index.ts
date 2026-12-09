/// <reference types="@cloudflare/workers-types" />
import { tasksApi } from './tasks'

interface Env {
  DB: D1Database
  ASSETS: Fetcher
  REQUIRE_ACCESS?: string
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })

const MONTH = /^\d{4}-\d{2}$/
const MAX_BODY = 900_000

/** Email of the signed-in person, set by Cloudflare Access in front of the app. */
function whoIs(req: Request): string | null {
  return req.headers.get('cf-access-authenticated-user-email')
}

async function readBody(req: Request): Promise<string | Response> {
  const text = await req.text()
  if (text.length > MAX_BODY) return json({ error: 'Too large' }, 413)
  try {
    const v = JSON.parse(text)
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error()
  } catch {
    return json({ error: 'Body must be a JSON object' }, 400)
  }
  return text
}

async function api(req: Request, env: Env, url: URL): Promise<Response> {
  const who = whoIs(req)
  if (env.REQUIRE_ACCESS === 'true' && !who) return json({ error: 'Sign in through Cloudflare Access' }, 401)
  const path = url.pathname.replace(/^\/api/, '')

  if (path === '/me' && req.method === 'GET') return json({ email: who })
  if (path === '/tasks' || path.startsWith('/tasks/')) return tasksApi(req, env.DB, who, path.slice('/tasks'.length))

  if (path === '/budget' && req.method === 'GET') {
    const [cfg, months] = await env.DB.batch([
      env.DB.prepare('SELECT body, updated_at FROM budget_config WHERE id = 1'),
      env.DB.prepare('SELECT month, body, updated_at FROM budget_months ORDER BY month'),
    ])
    const c = cfg.results[0] as { body: string; updated_at: string } | undefined
    return json({
      config: c ? JSON.parse(c.body) : null,
      months: Object.fromEntries((months.results as { month: string; body: string }[]).map((m) => [m.month, JSON.parse(m.body)])),
      stamp: [c?.updated_at ?? '', ...(months.results as { updated_at: string }[]).map((m) => m.updated_at)].sort().pop() ?? '',
    })
  }

  if (path === '/budget/config' && req.method === 'PUT') {
    const body = await readBody(req)
    if (body instanceof Response) return body
    await env.DB.prepare(
      `INSERT INTO budget_config (id, body, updated_by) VALUES (1, ?1, ?2)
       ON CONFLICT(id) DO UPDATE SET body = ?1, updated_by = ?2, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
    )
      .bind(body, who)
      .run()
    return json({ ok: true })
  }

  const m = path.match(/^\/budget\/months\/(.+)$/)
  if (m && MONTH.test(m[1])) {
    if (req.method === 'PUT') {
      const body = await readBody(req)
      if (body instanceof Response) return body
      await env.DB.prepare(
        `INSERT INTO budget_months (month, body, updated_by) VALUES (?1, ?2, ?3)
         ON CONFLICT(month) DO UPDATE SET body = ?2, updated_by = ?3, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
      )
        .bind(m[1], body, who)
        .run()
      return json({ ok: true })
    }
    if (req.method === 'DELETE') {
      await env.DB.prepare('DELETE FROM budget_months WHERE month = ?1').bind(m[1]).run()
      return json({ ok: true })
    }
  }
  return json({ error: 'Not found' }, 404)
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url)
    if (url.pathname.startsWith('/api/')) {
      try {
        return await api(req, env, url)
      } catch (e) {
        return json({ error: (e as Error).message }, 500)
      }
    }
    return env.ASSETS.fetch(req)
  },
} satisfies ExportedHandler<Env>
