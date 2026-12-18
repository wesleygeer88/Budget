import { useEffect, useState, type ReactNode } from 'react'
import { NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { modules } from '../modules/registry'

function useSignedIn() {
  const [email, setEmail] = useState<string | null>(null)
  useEffect(() => {
    fetch('/api/me')
      .then((r) => (r.ok && (r.headers.get('content-type') ?? '').includes('json') ? r.json() : null))
      .then((j) => setEmail(j?.email ?? null))
      .catch(() => {})
  }, [])
  return email
}

/** Each module's Provider (if any) wraps the whole app. */
function Providers({ children }: { children: ReactNode }) {
  return modules.reduceRight<ReactNode>((inner, m) => (m.Provider ? <m.Provider key={m.id}>{inner}</m.Provider> : inner), children)
}

export function Shell() {
  return (
    <Providers>
      <ShellLayout />
    </Providers>
  )
}

/** True when the current URL is inside the module's base path (e.g. /tasks or /tasks/today). */
function isInside(pathname: string, base: string) {
  return pathname === base || pathname.startsWith(`${base}/`)
}

function ShellLayout() {
  const email = useSignedIn()
  const { pathname } = useLocation()
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">Life App</div>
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
                    m.sections?.map((s) => (
                      <NavLink key={s.path} to={`${m.path}/${s.path}`} className="nav-section">
                        {s.label}
                      </NavLink>
                    ))
                  ))}
              </div>
            )
          })}
        </nav>
        {email && <div className="who">{email}</div>}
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
      <main className="content">
        <Routes>
          <Route path="/" element={<Navigate to={modules[0].path} replace />} />
          {modules.map((m) => (
            <Route key={m.id} path={`${m.path}/*`} element={<m.Root />} />
          ))}
        </Routes>
      </main>
    </div>
  )
}
