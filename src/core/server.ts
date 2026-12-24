import { useSyncExternalStore } from 'react'

/**
 * Talking to the app's server. Every section goes through `api`, so the whole app knows whether the server can be
 * reached and whether you're still signed in (see ConnectionBar).
 */

export type Connection = 'ok' | 'offline' | 'signed-out'

let connection: Connection = 'ok'
/** How many sections have changes on their way to the server. */
let saving = 0
const listeners = new Set<() => void>()
const tell = () => listeners.forEach((l) => l())
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}
function report(next: Connection) {
  if (next === connection) return
  connection = next
  tell()
}
export function countSaving(by: 1 | -1) {
  saving += by
  tell()
}
export const useConnection = () => useSyncExternalStore(subscribe, () => connection)
export const useSaving = () => useSyncExternalStore(subscribe, () => saving > 0)

/** The request never got to the app's server: no signal, the server is down, or the sign-in ran out. Worth sending again. */
export class Unreachable extends Error {}

/** The server answered, but something went wrong inside it (its database can stumble for a moment). Worth another try. */
export class Stumbled extends Error {}

/** Call the app's server and give back its JSON. Throws `Unreachable`, `Stumbled`, or an Error with the server's own message. */
export async function api<T = Record<string, unknown>>(method: string, path: string, body?: unknown): Promise<T> {
  let r: Response
  try {
    r = await fetch(`/api${path}`, {
      method,
      // An expired sign-in answers with a redirect to the sign-in page; following it here would just fail.
      redirect: 'manual',
      headers: body === undefined ? { accept: 'application/json' } : { accept: 'application/json', 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    report('offline')
    throw new Unreachable("Can't reach the server")
  }
  if (r.type === 'opaqueredirect' || r.status === 401 || r.status === 403) {
    report('signed-out')
    throw new Unreachable("You're signed out")
  }
  // The app's own server always answers in JSON, also when it says no. Anything else came from something in between.
  const isJson = (r.headers.get('content-type') ?? '').includes('json')
  if (!isJson && (r.ok || r.status >= 500)) {
    report('offline')
    throw new Unreachable("Can't reach the server")
  }
  report('ok')
  const j = isJson ? await r.json().catch(() => null) : null
  if (!r.ok) throw new (r.status >= 500 ? Stumbled : Error)((j as { error?: string } | null)?.error ?? `Error ${r.status}`)
  return j as T
}
