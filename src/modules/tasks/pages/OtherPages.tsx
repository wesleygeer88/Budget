import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useConfirm, usePrompt } from '../../../core/feedback'
import { NotFound } from '../../../core/NotFound'
import { COLORS } from '../lib/model'
import { useTasks } from '../lib/store'
import { Dot } from '../components/bits'
import { EmptyState } from '../components/TaskList'
import { FilterView } from './DateViews'

export function LabelView() {
  const { id } = useParams()
  const { data } = useTasks()
  const label = data.labels.find((l) => l.id === id)
  if (!label) return <NotFound what="label" to="/tasks/labels" back="Go to Labels" />
  return <FilterView title={`@${label.name}`} filter={(t) => t.labels.includes(label.id)} empty="No open tasks with this label" defaults={{ labels: [label.id] }} />
}

export function AssignedView() {
  const { data } = useTasks()
  return <FilterView title="Assigned to me" filter={(t) => !!data.me && t.assignee === data.me} empty="Nothing assigned to you" defaults={{ assignee: data.me }} />
}

export function PriorityView() {
  return <FilterView title="Priority 1" filter={(t) => t.priority === 1} empty="No priority 1 tasks" defaults={{ priority: 1 }} />
}

export function SearchView() {
  const [params] = useSearchParams()
  const q = (params.get('q') ?? '').trim().toLowerCase()
  return (
    <FilterView
      title={q ? `Search: ${q}` : 'Search'}
      filter={(t) => !!q && (t.content.toLowerCase().includes(q) || t.description.toLowerCase().includes(q))}
      empty={q ? 'No open tasks match' : 'Type in the search box'}
    />
  )
}

/** Labels and the names shown for each person. */
export function LabelsPage() {
  const { data, addLabel, updateLabel, deleteLabel, renamePerson } = useTasks()
  const [name, setName] = useState('')
  const confirm = useConfirm()
  const prompt = usePrompt()
  const count = (id: string) => data.tasks.filter((t) => !t.completed_at && t.labels.includes(id)).length
  return (
    <div className="tasks-page">
      <header className="tasks-head">
        <h1>Labels</h1>
      </header>
      <form
        className="section-form"
        onSubmit={(e) => {
          e.preventDefault()
          if (name.trim() && !data.labels.some((l) => l.name.toLowerCase() === name.trim().toLowerCase())) addLabel(name.trim().replace(/^@/, ''))
          setName('')
        }}
      >
        <input placeholder="New label" value={name} onChange={(e) => setName(e.target.value)} />
        <button type="submit" className="primary" disabled={!name.trim()}>
          Add label
        </button>
      </form>
      <ul className="plain-list">
        {data.labels.map((l) => (
          <li key={l.id}>
            <Dot color={l.color} />
            <Link to={`/tasks/labels/${l.id}`}>@{l.name}</Link>
            <span className="muted small">{count(l.id) || ''}</span>
            <span className="spacer" />
            <select aria-label="Color" value={l.color} onChange={(e) => updateLabel(l.id, { color: e.target.value })}>
              {COLORS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="small"
              onClick={async () => {
                const n = await prompt({ title: 'Rename label', label: 'Name', value: l.name })
                if (n) updateLabel(l.id, { name: n.replace(/^@/, '') })
              }}
            >
              Rename
            </button>
            <button
              type="button"
              className="small danger"
              onClick={async () => {
                if (await confirm({ title: `Delete “${l.name}”?`, text: 'Tasks with this label keep everything else.', confirm: 'Delete', danger: true })) deleteLabel(l.id)
              }}
            >
              Delete
            </button>
          </li>
        ))}
        {!data.labels.length && <li className="muted">No labels yet. Add one here or type @label when adding a task.</li>}
      </ul>

      <h2 className="sub-h">People</h2>
      <p className="hint">Names used for assigning tasks (type +Name when adding one). Everyone appears here after signing in once.</p>
      <ul className="plain-list">
        {data.people.map((p) => (
          <li key={p.email}>
            <span className="avatar">{p.name.slice(0, 1).toUpperCase()}</span>
            <input
              aria-label={`Name for ${p.email}`}
              defaultValue={p.name}
              onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== p.name && renamePerson(p.email, e.target.value.trim())}
            />
            <span className="muted small">{p.email}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function CompletedView() {
  const { data, undoCompletion } = useTasks()
  const byDay = new Map<string, typeof data.completions>()
  for (const c of data.completions) {
    const day = new Date(c.completed_at).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
    byDay.set(day, [...(byDay.get(day) ?? []), c])
  }
  const person = (email: string | null) => (email ? (data.people.find((p) => p.email === email)?.name ?? email) : '')
  return (
    <div className="tasks-page">
      <header className="tasks-head">
        <h1>Completed</h1>
        <Link className="small push" to="/tasks/deleted">
          Recently deleted
        </Link>
      </header>
      {[...byDay].map(([day, list]) => (
        <section key={day} className="task-group">
          <header className="section-head">
            <h2>{day}</h2>
          </header>
          {list.map((c) => {
            const project = data.projects.find((p) => p.id === c.project_id)
            // Only the latest completion of a task can be undone (repeating tasks complete many times).
            const stillThere = data.tasks.some((t) => t.id === c.task_id) && data.completions.find((x) => x.task_id === c.task_id) === c
            return (
              <div key={c.id} className="done-row">
                <span className="check done static" aria-hidden>
                  <svg viewBox="0 0 16 16">
                    <path d="M4.5 8.2l2.3 2.3 4.7-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
                <span className="done-text">
                  {c.content}
                  <span className="muted small">
                    {' '}
                    · {person(c.completed_by)} · {new Date(c.completed_at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })} ·{' '}
                    {project?.name ?? 'Inbox'}
                  </span>
                </span>
                {stillThere && (
                  <button type="button" className="link small" onClick={() => undoCompletion(c)}>
                    Undo
                  </button>
                )}
              </div>
            )
          })}
        </section>
      ))}
      {!data.completions.length && <EmptyState title="Nothing completed yet" />}
    </div>
  )
}
