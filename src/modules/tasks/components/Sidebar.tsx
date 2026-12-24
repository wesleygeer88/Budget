import { useState, type ReactNode } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { useSortable } from '../../../core/useSortable'
import { formatDue } from '../lib/dates'
import { parseFilter } from '../lib/filter'
import type { Project } from '../lib/model'
import { withInner } from '../lib/projects'
import { bySort, nextPosition, useTasks } from '../lib/store'
import { Dot } from './bits'

/** Tasks' part of the sidebar: the views, favorites, then projects. A task can be dropped on Inbox, Today or a project. */
export function TasksSidebar() {
  const { data, open, projects, today, openQuickAdd, edit, status, updateTasks } = useTasks()
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  if (status === 'offline') return null
  const todayCount = open.filter((t) => t.due_date && t.due_date <= today).length
  const overdue = open.some((t) => t.due_date && t.due_date < today)
  const archived = data.projects.length > projects.length
  return (
    <div className="tasks-side">
      <button type="button" className="side-add" onClick={() => openQuickAdd()} title="Add task (Q)">
        <span className="plus">+</span> Add task
      </button>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          navigate(`/tasks/search?q=${encodeURIComponent(q)}`)
        }}
      >
        <input className="side-search" type="search" placeholder="Search tasks" value={q} onChange={(e) => setQ(e.target.value)} />
      </form>
      <SideLink to="/tasks/inbox" onTask={(id) => updateTasks([id], () => ({ project_id: null, section_id: null, parent_id: null }), 'Moved to Inbox')}>
        Inbox <Count n={open.filter((t) => !t.project_id && !t.parent_id).length} />
      </SideLink>
      <SideLink to="/tasks/today" onTask={(id) => updateTasks([id], () => ({ due_date: today }), `Moved to ${formatDue(today, null, today).label}`)}>
        Today <Count n={todayCount} over={overdue} />
      </SideLink>
      <NavLink to="/tasks/upcoming" className="nav-section">
        Upcoming
      </NavLink>
      <NavLink to="/tasks/assigned" className="nav-section">
        Assigned to me <Count n={open.filter((t) => data.me && t.assignee === data.me).length} />
      </NavLink>
      <NavLink to="/tasks/labels" end={false} className="nav-section">
        Filters & labels
      </NavLink>
      <NavLink to="/tasks/completed" className="nav-section">
        Completed
      </NavLink>
      <Favorites className="nav-section project-link" head={<div className="side-head">Favorites</div>} />
      <div className="side-head">
        <span>Projects</span>
        <button type="button" className="icon" aria-label="Add project" title="Add project" onClick={() => edit({ kind: 'project' })}>
          +
        </button>
      </div>
      <Projects className="nav-section project-link" />
      {archived && (
        <NavLink to="/tasks/archived" className="nav-section quiet">
          Archived projects
        </NavLink>
      )}
    </div>
  )
}

export const Count = ({ n, over }: { n: number; over?: boolean }) => <span className={`count ${over ? 'over' : ''}`}>{n || ''}</span>

/** A link tasks can be dropped on. */
function SideLink({ to, onTask, children }: { to: string; onTask(id: string): void; children: ReactNode }) {
  const { ref, mark, props } = useSortable<HTMLAnchorElement>({ id: to, label: '', enabled: false, into: { kind: 'row', drop: onTask } })
  return (
    <NavLink ref={ref} to={to} {...props} className={`nav-section ${mark ? 'drop-into' : ''}`}>
      {children}
    </NavLink>
  )
}

/** Favorite projects, filters and labels. Used in the sidebar and on Browse. */
export function Favorites({ className, head }: { className?: string; head: ReactNode }) {
  const { data, projects, open, today } = useTasks()
  const matches = (query: string) => {
    const lists = parseFilter(query, data, today)
    return typeof lists === 'string' ? 0 : open.filter((t) => lists.some((l) => l.match(t))).length
  }
  const all = [
    ...projects.filter((p) => p.project.favorite).map(({ project: p }) => ({ ...p, to: `projects/${p.id}`, n: open.filter((t) => t.project_id === p.id && !t.parent_id).length })),
    ...data.filters.filter((f) => f.favorite).sort(bySort).map((f) => ({ ...f, to: `filters/${f.id}`, n: matches(f.query) })),
    ...data.labels.filter((l) => l.favorite).sort(bySort).map((l) => ({ ...l, name: `@${l.name}`, to: `labels/${l.id}`, n: open.filter((t) => t.labels.includes(l.id)).length })),
  ]
  if (!all.length) return null
  return (
    <>
      {head}
      <nav aria-label="Favorites">
        {all.map((x) => (
          <NavLink key={x.id} to={`/tasks/${x.to}`} className={className}>
            <Dot color={x.color} /> <span className="pname">{x.name}</span> <Count n={x.n} />
          </NavLink>
        ))}
      </nav>
    </>
  )
}

const CLOSED = 'life-app.tasks.closed-projects'

/** All projects, each with the ones inside it. Drag to put them in order. Used in the sidebar and on Browse. */
export function Projects({ className }: { className?: string }) {
  const { projects } = useTasks()
  /** Which ones hide the projects inside them, remembered on this device. */
  const [closed, setClosed] = useState<string[]>(() => JSON.parse(localStorage.getItem(CLOSED) ?? '[]') as string[])
  const toggle = (id: string) => {
    const next = closed.includes(id) ? closed.filter((x) => x !== id) : [...closed, id]
    setClosed(next)
    localStorage.setItem(CLOSED, JSON.stringify(next))
  }
  const all = projects.map((p) => p.project)
  const hidden = new Set(closed.flatMap((id) => [...withInner(all, id)].filter((x) => x !== id)))
  return (
    <nav aria-label="Projects">
      {projects
        .filter((p) => !hidden.has(p.project.id))
        .map(({ project, depth }) => (
          <ProjectLink
            key={project.id}
            project={project}
            depth={depth}
            className={className}
            siblings={all.filter((p) => p.parent_id === project.parent_id)}
            toggle={all.some((p) => p.parent_id === project.id) ? { closed: closed.includes(project.id), run: () => toggle(project.id) } : undefined}
          />
        ))}
    </nav>
  )
}

function ProjectLink({ project, depth, className, siblings, toggle }: { project: Project; depth: number; className?: string; siblings: Project[]; toggle?: { closed: boolean; run(): void } }) {
  const { data, open, updateProject, updateTasks } = useTasks()
  const mine = open.filter((t) => t.project_id === project.id && !t.parent_id)
  const { ref, mark, props } = useSortable<HTMLDivElement>({
    id: project.id,
    label: project.name,
    kind: 'project',
    list: siblings,
    can: (held) => !withInner(data.projects, held).has(project.id),
    move: (id, position) => updateProject(id, { position, parent_id: project.parent_id }),
    into: { kind: 'row', drop: (id) => updateTasks([id], () => ({ project_id: project.id, section_id: null, parent_id: null, position: nextPosition(mine) }), `Moved to ${project.name}`) },
    ignore: 'button',
  })
  return (
    <div ref={ref} {...props} className={`project-line ${mark ? `drop-${mark}` : ''}`} style={{ ['--in' as string]: `${depth * 14}px` }}>
      {toggle && (
        <button type="button" className={`collapse ${toggle.closed ? 'closed' : ''}`} aria-label={`${toggle.closed ? 'Show' : 'Hide'} the projects in ${project.name}`} onClick={toggle.run}>
          ▾
        </button>
      )}
      <NavLink to={`/tasks/projects/${project.id}`} className={className} draggable={false}>
        <Dot color={project.color} /> <span className="pname">{project.name}</span> <Count n={mine.length} />
      </NavLink>
    </div>
  )
}
