import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { NavLink, useLocation, useParams } from 'react-router-dom'
import { modules } from '../modules/registry'
import { generalHelp } from './generalHelp'
import type { HelpTopic } from './module'
import { whatsNew } from './whatsNew'

interface Group {
  id: string
  name: string
  topics: HelpTopic[]
}

/** The words of a topic, for searching. */
function textOf(n: ReactNode): string {
  if (n == null || typeof n === 'boolean') return ''
  if (typeof n === 'string' || typeof n === 'number') return String(n)
  if (Array.isArray(n)) return n.map(textOf).join(' ')
  if (typeof n === 'object' && 'props' in n) return textOf((n.props as { children?: ReactNode }).children)
  return ''
}

const GROUPS: Group[] = [{ id: 'general', name: 'The whole app', topics: generalHelp }, ...modules.map((m) => ({ id: m.id, name: m.name, topics: m.help }))]

/** /help (everything), /help/tasks (one section) and /help/new (what changed, newest first). */
export function HelpPage() {
  const { section } = useParams()
  const { hash } = useLocation()
  const [q, setQ] = useState('')
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  const search = useMemo(
    () => new Map(GROUPS.flatMap((g) => g.topics.map((t) => [t, `${g.name} ${t.title} ${t.words ?? ''} ${textOf(t.body)}`.toLowerCase()] as const))),
    [],
  )
  const groups = GROUPS.filter((g) => words.length > 0 || !section || g.id === section)
    .map((g) => ({ ...g, topics: g.topics.filter((t) => words.every((w) => search.get(t)!.includes(w))) }))
    .filter((g) => g.topics.length)

  // Open the topic named in the address (/help/tasks#repeat) and bring it into view.
  useEffect(() => {
    const el = hash ? document.getElementById(`help-${hash.slice(1)}`) : null
    if (!el) return
    ;(el as HTMLDetailsElement).open = true
    el.scrollIntoView({ block: 'start' })
  }, [hash, section])

  return (
    <div className="plain-page">
      <h1>{section === 'new' && !words.length ? "What's new" : 'Help'}</h1>
      <input className="help-search" type="search" placeholder="Search help" aria-label="Search help" value={q} onChange={(e) => setQ(e.target.value)} />
      <nav className="help-picks" aria-label="Help topics">
        <NavLink to="/help" end>
          Everything
        </NavLink>
        {GROUPS.map((g) => (
          <NavLink key={g.id} to={`/help/${g.id}`}>
            {g.name}
          </NavLink>
        ))}
        <NavLink to="/help/new">What's new</NavLink>
      </nav>

      {section === 'new' && !words.length ? (
        <ul className="new-list card">
          {whatsNew.map((c, i) => (
            <li key={i}>
              <strong>{c.title}</strong>
              <span className="tag">{c.section}</span>
              <div>{c.text}</div>
              <div className="muted small">
                {new Date(`${c.date}T12:00`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })} · asked for by {c.by}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        groups.map((g) => (
          <section key={g.id} className="help-group" aria-label={`${g.name} help`}>
            <h2>{g.name}</h2>
            {g.topics.map((t) => (
              <details key={`${t.id}${words.length ? '-found' : ''}`} id={`help-${t.id}`} className="help-topic" open={words.length > 0 && groups.length < 3 && g.topics.length < 4}>
                <summary>{t.title}</summary>
                <div className="help-body">{t.body}</div>
              </details>
            ))}
          </section>
        ))
      )}
      {!groups.length && section !== 'new' && <p className="muted">{q ? `Nothing in Help matches “${q}”.` : "There's no help section with that name."}</p>}
    </div>
  )
}
