import { formatDate, todayLocal } from '../../tasks/lib/dates'

/** "today", "yesterday", "Dec 3", "Dec 3 2025" */
export const onDate = (date: string, today = todayLocal()) => formatDate(date, today).replace(/^(Today|Tomorrow|Yesterday)$/, (w) => w.toLowerCase())
/** The same for a moment, on this device's clock. */
export const onDay = (at: string) => onDate(todayLocal(new Date(at)))

/** "2026-12" → "Dec 2026" */
export const monthWords = (m: string) => new Date(Number(m.slice(0, 4)), Number(m.slice(5)) - 1, 1).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })

export function warrantyWords(until: string, today = todayLocal()): string {
  return until < today ? `warranty ended ${onDate(until, today)}` : `warranty until ${onDate(until, today)}`
}

/** A link that calls a number typed any way, "(555) 010-1234 ext. 5" too. */
export function callLink(phone: string): string {
  const [number, ext] = phone.split(/\s*(?:ext\.?|x)\s*/i)
  return `tel:${number.replace(/(?!^\+)\D/g, '')}${ext ? `,${ext.replace(/\D/g, '')}` : ''}`
}

/** A link to a website typed with or without https://. */
export const webLink = (site: string) => (/^https?:\/\//i.test(site) ? site : `https://${site.replace(/^\/+/, '')}`)
/** "https://www.example.com/book/" → "example.com/book" */
export const siteName = (site: string) => site.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/$/, '')
