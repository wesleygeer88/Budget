import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useConfirm, usePrompt } from '../../../core/feedback'
import { hasMouse } from '../../../core/drag'
import { NotFound } from '../../../core/NotFound'
import { Popover } from '../../../core/Popover'
import { bySort, groupTasks } from '../lib/arrange'
import type { Project, Section } from '../lib/model'
import { nextPosition, useTasks } from '../lib/store'
import { Dot } from '../components/bits'
import { TaskPage, type Block } from '../components/TaskPage'

/** One project (or the Inbox when there's no id): loose tasks, then each section. */
export function ProjectView({ inbox }: { inbox?: boolean }) {
  const { id } = useParams()
  const projectId = inbox ? null : (id ?? null)
  const { data, projects, today, viewOf, archiveProject } = useTasks()
  const project = projectId ? data.projects.find((p) => p.id === projectId) : null
  const [addingSection, setAddingSection] = useState(false)
  if (!inbox && !project) return <NotFound what="project" to="/tasks/today" back="Go to Today" />

  const view = inbox ? 'inbox' : `project:${projectId}`
  const { group, layout, done } = viewOf(view)
  const board = layout === 'board'
  const tasks = data.tasks.filter((t) => t.project_id === projectId && !t.parent_id && (done || !t.completed_at))
  const sections = data.sections.filter((s) => s.project_id === projectId).sort(bySort)
  const part = (section: Section | null): Block => {
    const inside = tasks.filter((t) => (t.section_id ?? null) === (section?.id ?? null))
    const place = { project_id: projectId, section_id: section?.id ?? null }
    return {
      key: section?.id ?? 'none',
      title: section?.name ?? '',
      column: 'No section',
      tasks: inside,
      add: place,
      drop: (t) => (t.project_id === projectId && (t.section_id ?? null) === place.section_id && !t.parent_id ? {} : { ...place, parent_id: null, position: nextPosition(inside) }),
      actions: section && <SectionMenu section={section} all={sections} board={board} />,
    }
  }
  const loose = part(null)
  const blocks =
    group !== 'none'
      ? groupTasks(tasks, group, { data, projects, today, all: board }).map((g) => ({ ...g, add: { project_id: projectId, section_id: null, ...g.add } }))
      : [...(board && sections.length && !loose.tasks.length ? [] : [loose]), ...sections.map(part)]

  const outer = data.projects.find((p) => p.id === project?.parent_id)
  const archived = !!project && !projects.some((p) => p.project.id === project.id)
  const nothing = !tasks.length && !sections.length

  return (
    <TaskPage
      view={view}
      title={
        <>
          {project && <Dot color={project.color} />} {project ? project.name : 'Inbox'}
        </>
      }
      above={
        outer && (
          <p className="small outer">
            <Link to={`/tasks/projects/${outer.id}`}>{outer.name}</Link> ›
          </p>
        )
      }
      below={
        archived && (
          <div className="notice">
            <span>This project is archived. Its tasks don't show anywhere else.</span>
            <button type="button" className="small" onClick={() => archiveProject(project.id, false)}>
              Unarchive
            </button>
          </div>
        )
      }
      menu={project && <ProjectMenu project={project} archived={archived} addSection={() => setAddingSection(true)} />}
      usual="The order you put them in"
      groups={['date', 'deadline', 'priority', 'label', 'person']}
      canShowDone
      nested
      blocks={blocks}
      after={<AddSection open={addingSection} setOpen={setAddingSection} projectId={projectId} />}
      empty={
        nothing
          ? {
              title: inbox ? 'Your Inbox is clear' : 'No tasks yet',
              hint: inbox ? `Anything you add without a project lands here. Press ${hasMouse() ? 'Q' : '+'} to add a task from anywhere.` : undefined,
            }
          : null
      }
    />
  )
}

function ProjectMenu({ project, archived, addSection }: { project: Project; archived: boolean; addSection(): void }) {
  const { data, updateProject, archiveProject, duplicateProject, deleteProject, edit } = useTasks()
  const navigate = useNavigate()
  const confirm = useConfirm()
  return (
    <Popover button="⋯" className="icon-btn" title="Project options" align="right">
      {(close) => {
        const does = (run: () => void) => () => {
          close()
          run()
        }
        return (
          <div className="menu">
            <button type="button" onClick={does(() => edit({ kind: 'project', id: project.id }))}>
              Edit
            </button>
            <button type="button" onClick={does(() => updateProject(project.id, { favorite: !project.favorite }))}>
              {project.favorite ? 'Remove from favorites' : 'Add to favorites'}
            </button>
            <button type="button" onClick={does(addSection)}>
              Add section
            </button>
            <button
              type="button"
              onClick={does(() => {
                const made = duplicateProject(project.id)
                if (made) navigate(`/tasks/projects/${made.id}`)
              })}
            >
              Duplicate
            </button>
            <button type="button" onClick={does(() => archiveProject(project.id, !archived))}>
              {archived ? 'Unarchive' : 'Archive'}
            </button>
            <button
              type="button"
              className="danger"
              onClick={does(async () => {
                const n = data.tasks.filter((t) => t.project_id === project.id && !t.completed_at).length
                const text = n ? `Its ${n} open task${n > 1 ? 's go' : ' goes'} too. It stays in Recently deleted for 30 days.` : undefined
                if (await confirm({ title: `Delete “${project.name}”?`, text, confirm: 'Delete', danger: true })) {
                  deleteProject(project.id)
                  navigate('/tasks/today')
                }
              })}
            >
              Delete project
            </button>
          </div>
        )
      }}
    </Popover>
  )
}

function SectionMenu({ section, all, board }: { section: Section; all: Section[]; board: boolean }) {
  const { data, updateSection, deleteSection } = useTasks()
  const confirm = useConfirm()
  const prompt = usePrompt()
  const count = data.tasks.filter((t) => t.section_id === section.id && !t.completed_at).length
  const i = all.indexOf(section)
  /** Trade places with the section before or after it. */
  const swap = (other: Section) => {
    updateSection(section.id, { position: other.position })
    updateSection(other.id, { position: section.position === other.position ? section.position + (i < all.indexOf(other) ? -1 : 1) : section.position })
  }
  return (
    <Popover button="⋯" className="icon-btn" title="Section options" align="right">
      {(close) => {
        const does = (run: () => void) => () => {
          close()
          run()
        }
        return (
          <div className="menu">
            <button
              type="button"
              onClick={does(async () => {
                const name = await prompt({ title: 'Rename section', label: 'Name', value: section.name })
                if (name) updateSection(section.id, { name })
              })}
            >
              Rename
            </button>
            {i > 0 && (
              <button type="button" onClick={does(() => swap(all[i - 1]))}>
                Move {board ? 'left' : 'up'}
              </button>
            )}
            {i < all.length - 1 && (
              <button type="button" onClick={does(() => swap(all[i + 1]))}>
                Move {board ? 'right' : 'down'}
              </button>
            )}
            <button
              type="button"
              className="danger"
              onClick={does(async () => {
                const text = `Its ${count} task${count > 1 ? 's go' : ' goes'} too. It stays in Recently deleted for 30 days.`
                if (!count || (await confirm({ title: `Delete “${section.name}”?`, text, confirm: 'Delete', danger: true }))) deleteSection(section.id)
              })}
            >
              Delete section
            </button>
          </div>
        )
      }}
    </Popover>
  )
}

function AddSection({ open, setOpen, projectId }: { open: boolean; setOpen(open: boolean): void; projectId: string | null }) {
  const { addSection } = useTasks()
  if (!open)
    return (
      <button type="button" className="add-section" onClick={() => setOpen(true)}>
        <span>Add section</span>
      </button>
    )
  return (
    <form
      className="section-form"
      onSubmit={(e) => {
        e.preventDefault()
        const name = new FormData(e.currentTarget).get('name') as string
        if (name.trim()) addSection({ name: name.trim(), project_id: projectId })
        setOpen(false)
      }}
    >
      <input name="name" autoFocus placeholder="Name this section" onKeyDown={(e) => e.key === 'Escape' && setOpen(false)} />
      <button type="submit" className="primary">
        Add section
      </button>
      <button type="button" onClick={() => setOpen(false)}>
        Cancel
      </button>
    </form>
  )
}
