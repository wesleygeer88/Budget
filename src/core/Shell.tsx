import { NavLink, Navigate, Route, Routes } from 'react-router-dom'
import { modules } from '../modules/registry'

export function Shell() {
  return (
    <div className="shell">
      <main className="content">
        <Routes>
          <Route path="/" element={<Navigate to={modules[0].path} replace />} />
          {modules.map((m) => (
            <Route key={m.id} path={`${m.path}/*`} element={<m.Root />} />
          ))}
        </Routes>
      </main>
      <nav className="tabbar">
        {modules.map((m) => (
          <NavLink key={m.id} to={m.path}>
            <span aria-hidden>{m.icon}</span>
            <span>{m.name}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
