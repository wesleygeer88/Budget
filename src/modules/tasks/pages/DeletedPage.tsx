import { Navigate, useParams } from 'react-router-dom'
import { NotFound } from '../../../core/NotFound'
import { EmptyState } from '../components/TaskList'
import { useTasks } from '../lib/store'

const WHAT = { task: 'Task', section: 'Section', project: 'Project' }

/** What was deleted in the last 30 days, ready to bring back. */
export function DeletedPage() {
  const { data, restore } = useTasks()
  const name = (email: string | null) => data.people.find((p) => p.email === email)?.name ?? 'someone'
  return (
    <div className="tasks-page">
      <header className="tasks-head">
        <h1>Recently deleted</h1>
      </header>
      <p className="hint">Everything deleted in the last 30 days. Bring back puts it where it was, with its sub-tasks and sections.</p>
      <ul className="plain-list">
        {data.deletions.map((d) => (
          <li key={d.id}>
            <span className="done-text">
              {d.name}
              <span className="muted small">
                {' '}
                · {WHAT[d.kind]} · {name(d.deleted_by)} · {new Date(d.deleted_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
              </span>
            </span>
            <span className="spacer" />
            <button type="button" className="small" onClick={() => restore(d)}>
              Bring back
            </button>
          </li>
        ))}
      </ul>
      {!data.deletions.length && <EmptyState title="Nothing deleted lately" />}
    </div>
  )
}

/** Where "Copy link to task" leads: the task, open, in the project it's in now. */
export function TaskLink() {
  const { id } = useParams()
  const { data } = useTasks()
  const task = data.tasks.find((t) => t.id === id)
  if (!task) return <NotFound what="task" to="/tasks/today" back="Go to Today" />
  return <Navigate replace to={`/tasks/${task.project_id ? `projects/${task.project_id}` : 'inbox'}?task=${task.id}`} />
}
