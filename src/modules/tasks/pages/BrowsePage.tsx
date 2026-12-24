import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { usePrompt } from '../../../core/feedback'
import { Dot } from '../components/bits'
import { useTasks } from '../lib/store'

/** Everything that is in the sidebar on a computer, as a page for phones: search, the other views and projects. */
export function BrowsePage() {
  const { data, addProject } = useTasks()
  const navigate = useNavigate()
  const prompt = usePrompt()
  const [q, setQ] = useState('')
  const open = data.tasks.filter((t) => !t.completed_at)
  const count = (n: number) => <span className="muted small">{n || ''}</span>

  return (
    <div className="tasks-page">
      <header className="tasks-head">
        <h1>Browse</h1>
      </header>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (q.trim()) navigate(`/tasks/search?q=${encodeURIComponent(q.trim())}`)
        }}
      >
        <input className="browse-search" type="search" aria-label="Search tasks" placeholder="Search tasks" value={q} onChange={(e) => setQ(e.target.value)} />
      </form>
      <ul className="browse-list">
        <li>
          <Link to="/tasks/assigned">Assigned to me {count(open.filter((t) => data.me && t.assignee === data.me).length)}</Link>
        </li>
        <li>
          <Link to="/tasks/labels">Labels</Link>
        </li>
        <li>
          <Link to="/tasks/completed">Completed</Link>
        </li>
        <li>
          <Link to="/tasks/deleted">Recently deleted</Link>
        </li>
      </ul>
      <header className="section-head">
        <h2>Projects</h2>
        <button
          type="button"
          className="link small push"
          onClick={async () => {
            const name = await prompt({ title: 'Add project', label: 'Name', confirm: 'Add' })
            if (name) navigate(`/tasks/projects/${addProject({ name }).id}`)
          }}
        >
          Add project
        </button>
      </header>
      <ul className="browse-list">
        {data.projects
          .filter((p) => !p.archived)
          .map((p) => (
            <li key={p.id}>
              <Link to={`/tasks/projects/${p.id}`}>
                <Dot color={p.color} /> <span className="pname">{p.name}</span> {count(open.filter((t) => t.project_id === p.id && !t.parent_id).length)}
              </Link>
            </li>
          ))}
      </ul>
      {!data.projects.some((p) => !p.archived) && <p className="muted">No projects yet. A project holds tasks that belong together, like “Garden” or “Trip to Maine”.</p>}
    </div>
  )
}
