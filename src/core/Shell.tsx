import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { modules } from '../modules/registry'
import { AskClaude } from './AskClaude'
import { ConnectionBar, SaveSign } from './ConnectionBar'
import { ErrorBoundary } from './ErrorBoundary'
import { FeedbackProvider } from './feedback'
import { HelpPage } from './Help'
import { NotFound } from './NotFound'
import { AskIcon, useOpenAsk } from './openAsk'
import { SearchIcon, searchKeys, useOpenSearch } from './openSearch'
import { SearchProvider } from './Search'
import { pressedAway } from './secondTap'
import { api } from './server'

function useSignedIn() {
  const [email, setEmail] = useState<string | null>(null)
  useEffect(() => {
    api<{ email: string | null }>('GET', '/me').then(
      (j) => setEmail(j.email),
      () => {},
    )
  }, [])
  return email
}

/** The browser tab and bookmarks are named after the page: its heading, then the section ("Today · Tasks"). */
function usePageTitle(content: RefObject<HTMLElement | null>, section = 'Life App') {
  useEffect(() => {
    const el = content.current
    if (!el) return
    const update = () => {
      const h = el.querySelector('h1')?.textContent?.trim()
      document.title = h && h !== section ? `${h} · ${section}` : section
    }
    update()
    const watch = new MutationObserver(update)
    watch.observe(el, { subtree: true, childList: true, characterData: true })
    return () => watch.disconnect()
  }, [content, section])
}

/** Each module's Provider (if any) wraps the whole app. */
function Providers({ children }: { children: ReactNode }) {
  return modules.reduceRight<ReactNode>((inner, m) => (m.Provider ? <m.Provider key={m.id}>{inner}</m.Provider> : inner), children)
}

export function Shell() {
  return (
    <ErrorBoundary>
      <FeedbackProvider>
        <Providers>
          <SearchProvider>
            <AskClaude>{(chat) => <ShellLayout chat={chat} />}</AskClaude>
          </SearchProvider>
        </Providers>
      </FeedbackProvider>
    </ErrorBoundary>
  )
}

/** True when the current URL is inside the module's base path (e.g. /tasks or /tasks/today). */
function isInside(pathname: string, base: string) {
  return pathname === base || pathname.startsWith(`${base}/`)
}

function ShellLayout({ chat }: { chat: ReactNode }) {
  const email = useSignedIn()
  const { pathname } = useLocation()
  const content = useRef<HTMLElement>(null)
  const openSearch = useOpenSearch()
  const openAsk = useOpenAsk()
  usePageTitle(content, modules.find((m) => isInside(pathname, m.path))?.name)
  useEffect(pressedAway, [pathname])
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">Life App</div>
        <button type="button" className="nav-search" onClick={openSearch}>
          <SearchIcon /> Search <kbd aria-hidden>{searchKeys}</kbd>
        </button>
        <button type="button" className="nav-search nav-ask" onClick={openAsk}>
          <AskIcon /> Ask Claude
        </button>
        <nav>
          {modules.map((m) => {
            // Only the section you're in shows its sub-items; the others collapse to their name.
            const open = isInside(pathname, m.path)
            return (
              <div key={m.id} className={open ? 'nav-group open' : 'nav-group'}>
                <NavLink to={m.path} className="nav-module">
                  <span aria-hidden>{m.icon}</span> {m.name}
                </NavLink>
                {open &&
                  (m.Sidebar ? (
                    <m.Sidebar />
                  ) : (
                    m.pages.map((p) => (
                      <NavLink key={p.to} to={p.to} end={p.end} className="nav-section">
                        {p.label}
                      </NavLink>
                    ))
                  ))}
              </div>
            )
          })}
        </nav>
        <NavLink to="/help" className="nav-help">
          <span aria-hidden>?</span> Help
        </NavLink>
        <div className="who">
          {email}
          <SaveSign />
        </div>
      </aside>
      {/* On phones the sidebar is hidden; this bottom bar switches sections (each section has its own top tabs). */}
      <nav className="tabbar" aria-label="Sections">
        {modules.map((m) => (
          <NavLink key={m.id} to={m.path} className={isInside(pathname, m.path) ? 'active' : undefined}>
            <span aria-hidden className="tabbar-icon">{m.icon}</span>
            <span>{m.name}</span>
          </NavLink>
        ))}
      </nav>
      <main className="content" ref={content}>
        <ConnectionBar />
        <ErrorBoundary resetKey={pathname}>
          <Routes>
            <Route path="/" element={<Navigate to={modules[0].path} replace />} />
            {modules.map((m) => (
              <Route key={m.id} path={`${m.path}/*`} element={<m.Root />} />
            ))}
            <Route path="/help/:section?" element={<HelpPage />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </ErrorBoundary>
      </main>
      {chat}
    </div>
  )
}
