/// <reference types="@cloudflare/workers-types" />

/** Small helpers shared by every module's API. */

export type Json = Record<string, unknown>

export const now = () => new Date().toISOString()

export const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })

export const bad = (msg: string) => json({ error: msg }, 400)
export const notFound = () => json({ error: 'Not found' }, 404)

/** A day in a year that can be meant: one that's still being typed ("0027-01-05") would be lost in the past. */
export const DATE = /^(?:19[5-9]\d|20\d\d)-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/
export const MONTH = /^\d{4}-\d{2}$/
export const TIME = /^\d{2}:\d{2}$/
export const ID = /^[A-Za-z0-9_-]{1,64}$/

/** Read a JSON object body, refusing anything over `max` characters. */
export async function readJson(req: Request, max = 100_000): Promise<Json | Response> {
  const text = await req.text()
  if (text.length > max) return json({ error: 'Too large' }, 413)
  try {
    const v = text ? JSON.parse(text) : {}
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error()
    return v as Json
  } catch {
    return bad('Body must be a JSON object')
  }
}

/** Every module's API gets the same arguments. */
export interface ModuleApi {
  (req: Request, db: D1Database, who: string | null, path: string, env?: ModuleEnv): Promise<Response>
}

/** Worker secrets a module may need. */
export interface ModuleEnv {
  ANTHROPIC_API_KEY?: string
}
