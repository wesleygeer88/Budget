import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { modules } from '../modules/registry'
import { afterDialogs, dialogOpen, trapTab, useDialogKeys } from './dialogKeys'
import { findAmong, type Findable, type Found, type Ranked } from './find'
import { generalHelp } from './generalHelp'
import { MAC, OpenSearch, SearchIcon } from './openSearch'

/** Search over the whole app: Ctrl+K (⌘K on a Mac) or / from anywhere, Search in the sidebar, or the magnifier on phones. */
export function SearchProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const show = useCallback(() => setOpen(true), [])
  const isOpen = useRef(open)
  isOpen.current = open
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest('input, textarea, select, [contenteditable]')
      const combo = (MAC ? e.metaKey : e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k'
      const slash = e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey && !typing
      if (!combo && (!slash || dialogOpen())) return
      e.preventDefault()
      if (!isOpen.current) afterDialogs(() => setOpen(true))
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])
  return (
    <OpenSearch.Provider value={show}>
      {children}
      {open && <SearchWindow onClose={() => setOpen(false)} />}
    </OpenSearch.Provider>
  )
}

interface Option extends Omit<Found, 'to'> {
  to?: string
  /** Instead of a page to open: something to do. */
  run?(): void
  /** Not something found, so nothing to remember. */
  passing?: boolean
}
interface Group {
  name: string
  options: Option[]
}

/** How many of each kind to show before "Show all". */
const FEW = 5

const PAGES: Findable[] = [
  ...modules.map((m) => ({ key: m.path, icon: m.icon, label: m.name, detail: 'Section', to: m.path })),
  ...modules.flatMap((m) => m.pages.map((p) => ({ key: `page ${p.to}`, icon: m.icon, label: p.label, detail: m.name, to: p.to, text: m.name }))),
  { key: '/help', icon: '?', label: 'Help', detail: 'How everything works', to: '/help' },
  { key: '/help/new', icon: '?', label: "What's new", detail: 'Help', to: '/help/new' },
]
const HELP: Findable[] = [{ id: 'general', name: 'The whole app', help: generalHelp }, ...modules].flatMap((g) =>
  g.help.map((t) => ({ key: `help ${g.id} ${t.id}`, icon: '?', label: t.title, detail: `Help · ${g.name}`, to: `/help/${g.id}#${t.id}`, text: `help ${g.name} ${t.words}` })),
)

const RECENT = 'life-search-recent'
function recent(): Found[] {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT) ?? '[]') as unknown
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}
function remember({ key, icon, label, detail, to }: Found) {
  try {
    localStorage.setItem(RECENT, JSON.stringify([{ key, icon, label, detail, to }, ...recent().filter((r) => r.key !== key)].slice(0, FEW)))
  } catch {
    /* private window */
  }
}

function SearchWindow({ onClose }: { onClose(): void }) {
  const [typed, setTyped] = useState('')
  const [all, setAll] = useState<string[]>([])
  /** The option the arrows are at; the first one until they're used. */
  const [picked, setPicked] = useState<string | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  const { pathname } = useLocation()
  useDialogKeys(onClose)

  const query = typed.trim()
  // The registry never changes, so these hooks always run in the same order.
  // oxlint-disable-next-line react/rules-of-hooks
  const sections = modules.map((m) => ({ ...m, ...m.useFind(query) }))
  const busy = sections.some((s) => s.busy)
  const adds = sections.flatMap((s) => (s.add ?? []).map((a) => ({ key: `add ${a.label}`, icon: '+', passing: true, ...a })))
  const makes: Option[] = query ? sections.flatMap((s) => (s.make ? [{ key: `make ${s.id}`, icon: '+', ...s.make }] : [])) : []

  /** The best few of a kind, with a way to the rest. */
  const few = (name: string, found: (Option & { rank: number })[], more?: { label: string; to: string }) => {
    const short = !all.includes(name) && found.length > FEW
    const rest = more ?? (short ? { label: `Show all ${found.length}`, run: () => setAll([...all, name]) } : null)
    return { name, best: found[0]?.rank, options: [...(short ? found.slice(0, FEW) : found), ...(rest && found.length ? [{ key: `more ${name}`, icon: '…', passing: true, ...rest }] : [])] }
  }
  const here = modules.find((m) => pathname === m.path || pathname.startsWith(`${m.path}/`))
  const groups: Group[] = query
    ? [
        few('Pages', findAmong(PAGES, query)),
        few('Add', findAmong(adds.map((a) => ({ ...a, to: '', text: a.words })), query).map(({ key, rank }) => ({ ...adds.find((a) => a.key === key)!, rank }))),
        ...sections.map((s) => few(s.name, s.found, s.more)),
        // Help comes after the things themselves.
        few('Help', findAmong(HELP, query).map((h): Ranked => ({ ...h, rank: h.rank + 5 }))),
      ]
        .filter((g) => g.options.length)
        .sort((a, b) => a.best - b.best)
    : [
        { name: 'Recent', options: recent() },
        { name: 'Add', options: adds },
        here ? { name: `Pages in ${here.name}`, options: here.pages.map((p) => ({ key: p.to, icon: here.icon, label: p.label, to: p.to })) } : { name: 'Pages', options: PAGES.slice(0, modules.length) },
      ].filter((g) => g.options.length)

  const options = [...groups.flatMap((g) => g.options), ...makes]
  // While the server is still looking, Enter shouldn't pick what's only offered when nothing is found.
  const first = options[0] === makes[0] && busy ? undefined : options[0]
  const on = options.find((o) => o.key === picked) ?? first
  const idOf = (o: Option) => `search-${options.indexOf(o)}`

  useEffect(() => {
    if (picked) list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' })
  }, [picked])

  const choose = (o: Option) => {
    // "Show all" stays in the window.
    if (o.key.startsWith('more ') && o.run) return o.run()
    onClose()
    if (o.to && !o.passing) remember(o as Found)
    if (o.to) navigate(o.to)
    else o.run?.()
  }
  const step = (by: number) => {
    const at = on ? options.indexOf(on) : -1
    setPicked(options[(at + by + options.length) % options.length]?.key ?? null)
  }

  const row = (o: Option) => {
    const props = {
      id: idOf(o),
      role: 'option',
      'aria-selected': o === on,
      tabIndex: -1,
      className: 'search-option',
      children: (
        <>
          <span className="search-emoji" aria-hidden>
            {o.icon}
          </span>
          <span className="search-label">{o.label}</span>
          {o.detail && <span className="search-detail">{o.detail}</span>}
        </>
      ),
    }
    return o.to ? (
      <Link
        key={o.key}
        {...props}
        to={o.to}
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey) return // in a new tab, and Search stays open
          e.preventDefault()
          choose(o)
        }}
      />
    ) : (
      <button key={o.key} type="button" {...props} onClick={() => choose(o)} />
    )
  }

  return (
    <div className="search-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} className="search-window" role="dialog" aria-modal="true" aria-label="Search" onKeyDown={(e) => trapTab(e, box.current)}>
        <div className="search-head">
          <SearchIcon />
          <input
            autoFocus
            type="text"
            role="combobox"
            aria-label="Search everything"
            aria-expanded="true"
            aria-controls="search-list"
            aria-activedescendant={on && idOf(on)}
            aria-autocomplete="list"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
            placeholder="Search tasks, things, spending…"
            value={typed}
            onChange={(e) => {
              setTyped(e.target.value)
              setPicked(null)
              setAll([])
              list.current?.scrollTo(0, 0)
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return
              if (e.key === 'ArrowDown') step(1)
              else if (e.key === 'ArrowUp') step(-1)
              else if (e.key === 'Enter') {
                if (on) choose(on)
              } else return
              e.preventDefault()
            }}
          />
          <button type="button" className="link" onClick={onClose}>
            Cancel
          </button>
        </div>
        {/* Scrolling with a finger puts the keyboard away. */}
        <div className="search-list" id="search-list" role="listbox" aria-label="Results" ref={list} onTouchMove={() => (document.activeElement as HTMLElement | null)?.blur()}>
          {groups.map((g) => (
            <div key={g.name} role="group" aria-label={g.name}>
              <div className="search-group" aria-hidden>
                {g.name}
              </div>
              {g.options.map(row)}
            </div>
          ))}
          {query && !groups.length && <p className="search-none muted">{busy ? 'Looking…' : `Nothing found for “${query}”.`}</p>}
          {makes.length > 0 && <div className="search-make">{makes.map(row)}</div>}
        </div>
        <p className="search-keys muted" aria-hidden>
          <kbd>↑</kbd> <kbd>↓</kbd> choose <kbd>Enter</kbd> open <kbd>Esc</kbd> close
        </p>
      </div>
    </div>
  )
}
