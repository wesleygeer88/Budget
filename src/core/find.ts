/** Finding things by what's typed, the same way everywhere: Search (Ctrl+K) and the House's Ask page. */

export interface Found {
  key: string
  icon: string
  label: string
  /** Shown next to it: where it is, when it's due. */
  detail?: string
  /** The page that shows it, opened. */
  to: string
}

/** Something that can be found. */
export interface Findable extends Found {
  /** What it can be found by besides its label. */
  text?: string
}

/** `rank` says how well it fits; the lowest is best (see `fits`). */
export type Ranked = Found & { rank: number }

/** What a section has for the words typed in Search. */
export interface Findings {
  /** Best first. */
  found: Ranked[]
  /** More came up than `found` has, or the section has its own page for looking further. */
  more?: { label: string; to: string }
  /** Ways to add something, like "Add task". */
  add?: { label: string; words?: string; run(): void }[]
  /** Offered last: make something new out of the words themselves. */
  make?: { label: string; run(): void }
  /** The server is still looking. */
  busy?: boolean
}

/** Words that say nothing about what's being looked for: "What paint did we use in the living room?" */
const FILLER = new Set(
  "a an the is are was were do does did have has had i we you our my me it its in on at of for to from with and or what whats which where wheres when who whos how much many kind use used take takes put size's please find show".split(' '),
)

/** Lower case and without accents: "Café" and "cafe" are the same word. */
export const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** The words to look for: all of them, or only the telling ones of a question. Plurals also find one of them. */
export function tellingWords(query: string): string[] {
  const words = query.toLowerCase().replace(/[?!;"“”]|,(?!\d)|[.'’](?=\s|$)/g, ' ').split(/\s+/).filter(Boolean)
  const telling = words.filter((w) => !FILLER.has(w.replace(/['’]/g, '')))
  return (telling.length ? telling : words).map((w) => (w.length > 3 ? w.replace(/s$/, '') : w))
}

/** What a word can also look like, for one of it or more: battery and batterie(s), shelf and shelve(s), box(e). */
function forms(typed: string): string[] {
  const word = plain(typed)
  const also = [
    [/([^aeiou])y$/, '$1ie'], [/([^aeiou])ie$/, '$1y'],
    [/(l|r|a|ea)f$/, '$1ve'], [/(l|r|a|ea)ve$/, '$1f'], [/ife$/, 'ive'], [/ive$/, 'ife'],
    [/(x|ch|sh|ss)e$/, '$1'],
  ] as const
  return word.length > 3 ? [word, ...also.flatMap(([from, to]) => (from.test(word) ? [word.replace(from, to)] : []))] : [word]
}

/** Whether every word that's typed is somewhere in a text. */
export function mentions(query: string): (text: string) => boolean {
  const words = tellingWords(query).map(forms)
  return (text) => {
    const all = plain(text)
    return words.every((w) => w.some((f) => all.includes(f)))
  }
}

/**
 * How well things fit what's typed. 0: that's its name. 1: its name starts with it. 2: words of its name start with
 * the words. 3: they're somewhere in its name. 4: they're in its name and `text` together. null: it doesn't fit.
 */
export function fits(query: string): (x: { label: string; text?: string }) => number | null {
  const typed = plain(query.trim())
  const words = tellingWords(query).map(forms)
  return ({ label, text = '' }) => {
    if (!words.length) return null
    const name = plain(label)
    if (name === typed) return 0
    if (name.startsWith(typed)) return 1
    const parts = name.split(/[^\p{L}\p{N}]+/u)
    const every = (where: (form: string) => boolean) => words.every((w) => w.some(where))
    if (every((w) => parts.some((p) => p.startsWith(w)))) return 2
    if (every((w) => name.includes(w))) return 3
    const all = `${name} ${plain(text)}`
    return every((w) => all.includes(w)) ? 4 : null
  }
}

/** The things that fit, best first; equally good ones stay in the order they came in. */
export function findAmong(things: Findable[], query: string): Ranked[] {
  const fit = fits(query)
  return things
    .flatMap(({ text, ...x }) => {
      const rank = fit({ label: x.label, text })
      return rank === null ? [] : [{ ...x, rank }]
    })
    .sort((a, b) => a.rank - b.rank)
}
