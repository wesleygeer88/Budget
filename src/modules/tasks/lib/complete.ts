import { normalizeName } from './quickAdd'

/** Finishing a word in the add line: #project, /section, @label, +person. */
export interface Typing {
  sign: '#' | '/' | '@' | '+'
  typed: string
  /** Where the word is in the line. */
  start: number
  end: number
}

/** The word the cursor is in, when it starts with one of the signs. */
export function typingAt(text: string, cursor: number): Typing | null {
  const m = /(?:^|\s)([#/@+])(\S*)$/.exec(text.slice(0, cursor))
  if (!m) return null
  const rest = /^\S*/.exec(text.slice(cursor))![0]
  const start = cursor - m[2].length - 1
  // At the very beginning a slash is part of the name.
  if (m[1] === '/' && !text.slice(0, start).trim()) return null
  return { sign: m[1] as Typing['sign'], typed: m[2] + rest, start, end: cursor + rest.length }
}

/** What fits the letters typed so far, what starts with them first. */
export function fitting<T extends { name: string }>(items: T[], typed: string): T[] {
  const n = normalizeName(typed)
  const starts = (x: T) => normalizeName(x.name).startsWith(n)
  return [...items.filter(starts), ...items.filter((x) => !starts(x) && normalizeName(x.name).includes(n))]
}

/** A name written as one word, the way the add line reads it: "Side projects" is #Side-projects. */
export const oneWord = (name: string) => name.trim().replace(/\s+/g, '-')

/** The line with the word filled in, and where the cursor goes: behind it, ready for the next one. */
export function fillIn(text: string, at: Typing, name: string): { text: string; cursor: number } {
  const word = at.sign + oneWord(name)
  const after = text.slice(at.end)
  return { text: text.slice(0, at.start) + word + (/^\s/.test(after) ? '' : ' ') + after, cursor: at.start + word.length + 1 }
}
