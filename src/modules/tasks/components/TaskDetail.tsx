import { useEffect, useRef, useState } from 'react'
import { useToast } from '../../../core/feedback'
import { Popover } from '../../../core/Popover'
import { describeRecurrence, formatDue } from '../lib/dates'
import { useTasks } from '../lib/store'
import { AssigneeSelect, CheckCircle, DuePanel, Flag, LabelPanel, PriorityPanel, ProjectSelect, CalendarIcon, Dot } from './bits'
import { LinksIn } from './Rich'
import { TaskTree } from './TaskList'
import { AddTaskLine, TaskEditor } from './TaskEditor'

/** Full view of one task: edit everything, see and add sub-tasks. */
export function TaskDetail() {
  const { status, data, today, openTaskId, openTask, updateTask, deleteTask, completeTask, uncompleteTask } = useTasks()
  const task = data.tasks.find((t) => t.id === openTaskId)
  /** What's typed but not saved yet; null while untouched, so the other person's changes show and aren't overwritten. */
  const [typedName, setTypedName] = useState<string | null>(null)
  const [typedDesc, setTypedDesc] = useState<string | null>(null)
  const [showDone, setShowDone] = useState(false)
  const closeRef = useRef(() => {})
  const toast = useToast()

  useEffect(() => {
    setTypedName(null)
    setTypedDesc(null)
  }, [openTaskId])

  // Deleted here or by the other person.
  useEffect(() => {
    if (openTaskId && !task && status === 'ready') openTask(null)
  }, [openTaskId, task, openTask, status])

  useEffect(() => {
    if (!openTaskId) return
    const onKey = (e: KeyboardEvent) => {
      // Inner editors and popovers handle Escape first and stop it.
      if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('.quick-add, [role=alertdialog]')) closeRef.current()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [openTaskId])

  if (!task) return null
  const content = typedName ?? task.content
  const desc = typedDesc ?? task.description
  const close = () => {
    saveText()
    openTask(null)
  }
  closeRef.current = close
  function saveText() {
    if (!task) return
    const patch: { content?: string; description?: string } = {}
    if (content.trim() && content.trim() !== task.content) patch.content = content.trim()
    if (desc !== task.description) patch.description = desc
    if (Object.keys(patch).length) updateTask(task.id, patch)
    setTypedName(null)
    setTypedDesc(null)
  }

  const kids = data.tasks.filter((t) => t.parent_id === task.id)
  const openKids = kids.filter((t) => !t.completed_at)
  const doneKids = kids.filter((t) => t.completed_at)
  const parent = task.parent_id ? data.tasks.find((t) => t.id === task.parent_id) : null
  const project = task.project_id ? data.projects.find((p) => p.id === task.project_id) : null
  const labelNames = task.labels.map((id) => data.labels.find((l) => l.id === id)).filter(Boolean)
  const person = (email: string | null) => (email ? (data.people.find((p) => p.email === email)?.name ?? email) : 'someone')

  return (
    <div className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div
        className="dialog task-detail"
        role="dialog"
        aria-modal="true"
        aria-label="Task"
      >
        <header className="detail-head">
          <span className="crumbs">
            {project ? (
              <>
                <Dot color={project.color} /> {project.name}
              </>
            ) : (
              'Inbox'
            )}
            {parent && (
              <>
                {' '}
                ›{' '}
                <button type="button" className="link" onClick={() => openTask(parent.id)}>
                  {parent.content}
                </button>
              </>
            )}
          </span>
          <Popover button="⋯" className="icon-btn" title="More actions" align="right">
            {(shut) => (
              <div className="menu">
                <button
                  type="button"
                  onClick={() => {
                    shut()
                    navigator.clipboard?.writeText(`${location.origin}/tasks/task/${task.id}`).then(
                      () => toast('Link copied'),
                      () => toast("Couldn't copy the link", { bad: true }),
                    )
                  }}
                >
                  Copy link to task
                </button>
                <button
                  type="button"
                  className="danger"
                  onClick={() => {
                    shut()
                    deleteTask(task.id)
                  }}
                >
                  Delete task
                </button>
              </div>
            )}
          </Popover>
          <button type="button" className="icon" aria-label="Close" onClick={close}>
            ×
          </button>
        </header>
        <div className="detail-body">
          <div className="detail-main">
            <div className="detail-title">
              <CheckCircle task={task} onToggle={() => (task.completed_at ? uncompleteTask(task.id) : completeTask(task.id))} />
              <textarea
                className={`title-input ${task.completed_at ? 'struck' : ''}`}
                value={content}
                rows={1}
                aria-label="Task name"
                onChange={(e) => setTypedName(e.target.value.replace(/\n/g, ' '))}
                onBlur={saveText}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    ;(e.target as HTMLTextAreaElement).blur()
                  }
                }}
              />
            </div>
            <textarea
              className="desc-input"
              placeholder="Description"
              value={desc}
              rows={Math.min(12, Math.max(3, desc.split('\n').length + 1))}
              onChange={(e) => setTypedDesc(e.target.value)}
              onBlur={saveText}
            />
            <LinksIn text={`${content}\n${desc}`} />
            <div className="subtasks">
              <h3>
                Sub-tasks {kids.length > 0 && <span className="muted">{doneKids.length}/{kids.length}</span>}
              </h3>
              <div role="list">
                <TaskTree tasks={openKids} />
              </div>
              {!task.completed_at && (
                <AddTaskLine
                  label="Add sub-task"
                  defaults={{ parent_id: task.id, project_id: task.project_id, section_id: task.section_id }}
                />
              )}
              {doneKids.length > 0 && (
                <>
                  <button type="button" className="link small" onClick={() => setShowDone((s) => !s)}>
                    {showDone ? 'Hide' : 'Show'} {doneKids.length} completed
                  </button>
                  {showDone && (
                    <div role="list">
                      <TaskTree tasks={doneKids} reorderable={false} />
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
          <aside className="detail-side">
            <div className="field">
              <span className="field-label">Project</span>
              <ProjectSelect
                projectId={task.project_id}
                sectionId={task.section_id}
                onChange={(p, s) => updateTask(task.id, { project_id: p, section_id: s, ...(task.parent_id ? { parent_id: null } : {}) })}
              />
            </div>
            <div className="field">
              <span className="field-label">Date</span>
              <Popover
                className="field-btn"
                align="right"
                button={
                  task.due_date ? (
                    <span className={`due due-${formatDue(task.due_date, task.due_time, today).tone}`}>
                      <CalendarIcon /> {formatDue(task.due_date, task.due_time, today).label}
                    </span>
                  ) : (
                    <span className="muted">No date</span>
                  )
                }
              >
                {(c) => <DuePanel value={task} onChange={(v) => updateTask(task.id, v)} close={c} />}
              </Popover>
              {task.recurrence && <span className="muted small">↻ {task.due_string || describeRecurrence(task.recurrence)}</span>}
            </div>
            <div className="field">
              <span className="field-label">Priority</span>
              <Popover
                className="field-btn"
                align="right"
                button={
                  <>
                    <Flag p={task.priority} /> P{task.priority}
                  </>
                }
              >
                {(c) => <PriorityPanel value={task.priority} onChange={(p) => updateTask(task.id, { priority: p })} close={c} />}
              </Popover>
            </div>
            <div className="field">
              <span className="field-label">Labels</span>
              <Popover
                className="field-btn"
                align="right"
                button={labelNames.length ? labelNames.map((l) => `@${l!.name}`).join(' ') : <span className="muted">Add labels</span>}
              >
                {() => <LabelPanel value={task.labels} onChange={(ids) => updateTask(task.id, { labels: ids })} />}
              </Popover>
            </div>
            <div className="field">
              <span className="field-label">Assigned to</span>
              <AssigneeSelect value={task.assignee} onChange={(a) => updateTask(task.id, { assignee: a })} />
            </div>
            <div className="field muted small">
              Added by {person(task.created_by)} · {new Date(task.created_at).toLocaleDateString()}
            </div>
          </aside>
        </div>
      </div>
    </div>
  )
}

/** The quick-add dialog (press Q anywhere). */
export function QuickAddDialog() {
  const { quickAdd, closeQuickAdd } = useTasks()
  if (!quickAdd.open) return null
  return (
    <div className="dialog-backdrop top" onMouseDown={(e) => e.target === e.currentTarget && closeQuickAdd()}>
      <div className="dialog quick-add" role="dialog" aria-modal="true" aria-label="Quick add">
        <TaskEditor defaults={quickAdd.defaults} onClose={closeQuickAdd} keepOpen={false} />
      </div>
    </div>
  )
}
