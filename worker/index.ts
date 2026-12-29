/// <reference types="@cloudflare/workers-types" />
import { json, notFound, type ModuleApi } from './http'
import { budgetApi } from './budget'
import { tasksApi } from './tasks'
import { routinesApi } from './routines'
import { houseApi } from './house'
import { askApi } from './ask'

interface Env {
  DB: D1Database
  ASSETS: Fetcher
  REQUIRE_ACCESS?: string
  /** Secret, set in Cloudflare: lets the app call Claude (Ask Claude, House's Ask, reading receipts). */
  ANTHROPIC_API_KEY?: string
}

/** Each module's API lives under /api/<module>/ in its own file, with its own tables. */
const MODULES: Record<string, ModuleApi> = {
  budget: budgetApi,
  tasks: tasksApi,
  routines: routinesApi,
  house: houseApi,
  /** Not a section: the chat over all of them. */
  ask: askApi,
}

/** Email of the signed-in person, set by Cloudflare Access in front of the app. */
function whoIs(req: Request): string | null {
  return req.headers.get('cf-access-authenticated-user-email')
}

async function api(req: Request, env: Env, url: URL): Promise<Response> {
  const who = whoIs(req)
  if (env.REQUIRE_ACCESS === 'true' && !who) return json({ error: 'Sign in through Cloudflare Access' }, 401)
  const path = url.pathname.replace(/^\/api/, '')

  if (path === '/me' && req.method === 'GET') return json({ email: who })
  const [, name] = path.split('/')
  const mod = Object.hasOwn(MODULES, name) ? MODULES[name] : undefined
  if (mod) return mod(req, env.DB, who, path.slice(name.length + 1), env)
  return notFound()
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
