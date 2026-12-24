import { Link } from 'react-router-dom'
import { Count, Favorites, Projects } from '../components/Sidebar'
import { useTasks } from '../lib/store'

/** Everything that is in the sidebar on a computer, as a page for phones: the other views, favorites and projects. */
export function BrowsePage() {
  const { data, open, projects, edit } = useTasks()
  return (
    <div className="tasks-page">
      <header className="tasks-head">
        <h1>Browse</h1>
      </header>
      <nav className="browse-list" aria-label="More pages">
        <Link to="/tasks/assigned">
          Assigned to me <Count n={open.filter((t) => data.me && t.assignee === data.me).length} />
        </Link>
        <Link to="/tasks/labels">Filters & labels</Link>
        <Link to="/tasks/completed">Completed</Link>
        <Link to="/tasks/deleted">Recently deleted</Link>
        {data.projects.length > projects.length && <Link to="/tasks/archived">Archived projects</Link>}
      </nav>
      <div className="browse-list">
        <Favorites
          head={
            <header className="section-head">
              <h2>Favorites</h2>
            </header>
          }
        />
      </div>
      <header className="section-head">
        <h2>Projects</h2>
        <button type="button" className="link small push" onClick={() => edit({ kind: 'project' })}>
          Add project
        </button>
      </header>
      <div className="browse-list">
        <Projects />
      </div>
      {!projects.length && <p className="muted">No projects yet. A project holds tasks that belong together, like “Garden” or “Trip to Maine”.</p>}
    </div>
  )
}
