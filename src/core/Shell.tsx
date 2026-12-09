import { useEffect, useState, type ReactNode } from 'react'
import { NavLink, Navigate, Route, Routes } from 'react-router-dom'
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

function ShellLayout() {
  const email = useSignedIn()
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">Life App</div>
        <nav>
          {modules.map((m) => (
            <div key={m.id} className="nav-group">
              <NavLink to={m.path} className="nav-module">
                <span aria-hidden>{m.icon}</span> {m.name}
              </NavLink>
              {m.Sidebar ? (
                <m.Sidebar />
              ) : (
                m.sections?.map((s) => (
                <NavLink key={s.path} to={`${m.path}/${s.path}`} className="nav-section">
                  {s.label}
                </NavLink>
                ))
              )}
            </div>
          ))}
        </nav>
        {email && <div className="who">{email}</div>}
      </aside>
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
