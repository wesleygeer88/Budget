import { Fragment, type ReactNode } from 'react'

const LINK = /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|\b((?:https?:\/\/|www\.)[^\s<>"']+)/g
/** A full stop or bracket right after an address isn't part of it. */
const TRAIL = /[.,;:!?)\]]+$/

const href = (s: string) => (s.startsWith('www.') ? `https://${s}` : s)
const short = (s: string) => s.replace(/^https?:\/\//, '').replace(/\/$/, '')

interface Piece {
  text: string
  url?: string
}

/** Text cut at its web addresses. "[Filters](https://…)" shows just "Filters". */
export function pieces(text: string): Piece[] {
  const out: Piece[] = []
  let at = 0
  for (const m of text.matchAll(LINK)) {
    if (m.index > at) out.push({ text: text.slice(at, m.index) })
    if (m[1]) out.push({ text: m[1], url: m[2] })
    else {
      const url = m[3].replace(TRAIL, '')
      out.push({ text: short(url), url: href(url) })
      if (url.length < m[3].length) out.push({ text: m[3].slice(url.length) })
    }
    at = m.index + m[0].length
  }
  if (at < text.length) out.push({ text: text.slice(at) })
  return out
}

function Anchor({ piece }: { piece: Piece }) {
  return (
    <a href={piece.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
      {piece.text}
    </a>
  )
}

/** Text with its web addresses as links. */
export function Rich({ children }: { children: string }): ReactNode {
  return pieces(children).map((p, i) => <Fragment key={i}>{p.url ? <Anchor piece={p} /> : p.text}</Fragment>)
}

/** The links in some text, one per line, for next to a box where the text itself is being edited. */
export function LinksIn({ text }: { text: string }) {
  const links = pieces(text).filter((p) => p.url)
  if (!links.length) return null
  return (
    <ul className="links-in">
      {links.map((p, i) => (
        <li key={i}>
          <Anchor piece={p} />
        </li>
      ))}
    </ul>
  )
}
