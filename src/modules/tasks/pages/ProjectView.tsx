import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useConfirm, usePrompt } from '../../../core/feedback'
import { NotFound } from '../../../core/NotFound'
import { Popover } from '../../../core/Popover'
import type { Section } from '../lib/model'
import { nextPosition, useTasks } from '../lib/store'
import { Dot } from '../components/bits'
import { SelectButton } from '../components/SelectBar'
import { DropZone, EmptyState, TaskTree } from '../components/TaskList'
import { AddTaskLine } from '../components/TaskEditor'

/** One project (or the Inbox when there's no id): loose tasks, then each section. */
export function ProjectView({ inbox }: { inbox?: boolean }) {
  const { id } = useParams()
  const projectId = inbox ? null : (id ?? null)
  const { data, projects, updateTask, addSection, updateProject, archiveProject, duplicateProject, deleteProject, edit } = useTasks()
  const navigate = useNavigate()
  const project = projectId ? data.projects.find((p) => p.id === projectId) : null
  const [addingSection, setAddingSection] = useState(false)
  const confirm = useConfirm()

  if (!inbox && !project) return <NotFound what="project" to="/tasks/today" back="Go to Today" />

  const open = data.tasks.filter((t) => !t.completed_at && t.project_id === projectId)
  const sections = data.sections.filter((s) => s.project_id === projectId).sort((a, b) => a.position - b.position)
  const top = (sectionId: string | null) => open.filter((t) => !t.parent_id && (t.section_id ?? null) === sectionId)
  const moveTo = (sectionId: string | null) => (taskId: string) =>
    updateTask(taskId, { project_id: projectId, section_id: sectionId, parent_id: null, position: nextPosition(top(sectionId)) })
  const loose = top(null)
  const outer = data.projects.find((p) => p.id === project?.parent_id)
  const archived = !!project && !projects.some((p) => p.project.id === project.id)

  return (
    <div className="tasks-page">
      {outer && (
        <p className="small outer">
          <Link to={`/tasks/projects/${outer.id}`}>{outer.name}</Link> ›
        </p>
      )}
      <header className="tasks-head">
        <h1>
          {project && <Dot color={project.color} />} {project ? project.name : 'Inbox'}
        </h1>
        <span className="head-actions">
          <SelectButton />
          {project && (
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
                    <button type="button" onClick={does(() => setAddingSection(true))}>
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
          )}
        </span>
      </header>
      {archived && (
        <div className="notice">
          <span>This project is archived. Its tasks don't show anywhere else.</span>
          <button type="button" className="small" onClick={() => archiveProject(project.id, false)}>
            Unarchive
          </button>
        </div>
      )}

      <DropZone className="task-group" onDropTask={moveTo(null)}>
        <div role="list">
          <TaskTree tasks={loose} />
        </div>
        <AddTaskLine defaults={{ project_id: projectId, section_id: null }} />
        {!loose.length && !sections.length && (
          <EmptyState
            title={inbox ? 'Your Inbox is clear' : 'No tasks yet'}
            hint={inbox ? 'Anything you add without a project lands here. Press Q to add a task from anywhere.' : undefined}
          />
        )}
      </DropZone>

      {sections.map((s) => (
        <SectionBlock key={s.id} section={s} tasks={top(s.id)} onDropTask={moveTo(s.id)} />
      ))}

      {addingSection ? (
        <form
          className="section-form"
          onSubmit={(e) => {
            e.preventDefault()
            const name = new FormData(e.currentTarget).get('name') as string
            if (name.trim()) addSection({ name: name.trim(), project_id: projectId })
            setAddingSection(false)
          }}
        >
          <input name="name" autoFocus placeholder="Name this section" onKeyDown={(e) => e.key === 'Escape' && setAddingSection(false)} />
          <button type="submit" className="primary">
            Add section
          </button>
          <button type="button" onClick={() => setAddingSection(false)}>
            Cancel
          </button>
        </form>
      ) : (
        <button type="button" className="add-section" onClick={() => setAddingSection(true)}>
          <span>Add section</span>
        </button>
      )}
    </div>
  )
}

function SectionBlock({ section, tasks, onDropTask }: { section: Section; tasks: ReturnType<typeof useTasks>['data']['tasks']; onDropTask: (id: string) => void }) {
  const { updateSection, deleteSection, data } = useTasks()
  const [collapsed, setCollapsed] = useState(false)
  const confirm = useConfirm()
  const prompt = usePrompt()
  const count = data.tasks.filter((t) => t.section_id === section.id && !t.completed_at).length
  return (
    <DropZone className="task-group section" onDropTask={onDropTask}>
      <header className="section-head">
        <button type="button" className={`collapse ${collapsed ? 'closed' : ''}`} onClick={() => setCollapsed((c) => !c)} aria-label="Toggle section">
          ▾
        </button>
        <h2>{section.name}</h2>
        <span className="muted small">{count || ''}</span>
        <Popover button="⋯" className="icon-btn" title="Section options" align="right">
          {(close) => (
            <div className="menu">
              <button
                type="button"
                onClick={async () => {
                  close()
                  const name = await prompt({ title: 'Rename section', label: 'Name', value: section.name })
                  if (name) updateSection(section.id, { name })
                }}
              >
                Rename
              </button>
              <button
                type="button"
                className="danger"
                onClick={async () => {
                  close()
                  const text = `Its ${count} task${count > 1 ? 's go' : ' goes'} too. It stays in Recently deleted for 30 days.`
                  if (!count || (await confirm({ title: `Delete “${section.name}”?`, text, confirm: 'Delete', danger: true }))) deleteSection(section.id)
                }}
              >
                Delete section
              </button>
            </div>
          )}
        </Popover>
      </header>
      {!collapsed && (
        <>
          <div role="list">
            <TaskTree tasks={tasks} />
          </div>
          <AddTaskLine defaults={{ project_id: section.project_id, section_id: section.id }} />
        </>
      )}
    </DropZone>
  )
}
