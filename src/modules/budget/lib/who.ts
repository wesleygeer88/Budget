import type { Ledger } from './model'

const LAST_WHO = 'life-app.budget.who'
const letters = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '')

/** Which of the names under "Who uses it" in Setup is the person signed in ("Allie" for allie.smith@…). */
export function memberFor(me: Ledger['me'], members: string[]): string | undefined {
  if (!me) return undefined
  const known = [letters(me.name), letters(me.email.split('@')[0])]
  const fits = members.filter((m) => letters(m) && known.some((k) => k.startsWith(letters(m)) || k.endsWith(letters(m))))
  return fits.sort((a, b) => b.length - a.length)[0]
}

/** Who a new transaction is by: the person signed in, else whoever was picked last on this device. */
export function defaultWho({ me, settings: { members } }: Pick<Ledger, 'me' | 'settings'>): string {
  const last = localStorage.getItem(LAST_WHO)
  return memberFor(me, members) ?? (last && members.includes(last) ? last : members[0]) ?? ''
}
export const rememberWho = (who: string) => localStorage.setItem(LAST_WHO, who)
