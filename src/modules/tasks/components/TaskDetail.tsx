import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { trapTab, useDialogKeys } from '../../../core/dialogKeys'
import { useAskToClose } from '../../../core/feedback'
import { Popover } from '../../../core/Popover'
import { describeRecurrence, formatDue } from '../lib/dates'
import type { Task } from '../lib/model'
import { shortName } from '../lib/quickAdd'
import { useTasks } from '../lib/store'
import { AssigneeSelect, CheckCircle, DeadlineChip, DuePanel, Flag, LabelPanel, NO_DUE, PriorityPanel, ProjectSelect, CalendarIcon, Dot, typedDue } from './bits'
import { Comments } from './Comments'
import { TaskReminders } from './Reminders'
import { LinksIn } from '../../../core/Rich'
import { TaskTree } from './TaskList'
import { AddTaskLine, TaskEditor } from './TaskEditor'
import { TaskMenu } from './TaskMenu'
import { Detected, remindersIn, useLine } from './useLine'

/** The open task's window. */
export function TaskDetail() {
  const { status, data, openTaskId, openTask } = useTasks()
  const task = data.tasks.find((t) => t.id === openTaskId)
  // Deleted here or by the other person.
  useEffect(() => {
    if (openTaskId && !task && status === 'ready') openTask(null)
  }, [openTaskId, task, openTask, status])
  return task ? <TaskWindow key={task.id} task={task} /> : null
}

/** Full view of one task: edit everything, see and add sub-tasks and comments. */
function TaskWindow({ task }: { task: Task }) {
  const { data, today, openTask, updateTask, completeTask, completeForever, uncompleteTask, addReminder, addSection, labelIds } = useTasks()
  const { state } = useLocation()
  /** What's typed but not saved yet; null while untouched, so the other person's changes show and aren't overwritten. */
  const [typedName, setTypedName] = useState<string | null>(null)
  const [typedDesc, setTypedDesc] = useState<string | null>(null)
  /** "Not a date" was pressed for what's typed. */
  const [noDate, setNoDate] = useState(false)
  const [showDone, setShowDone] = useState(false)
  /** When the other person finishes the task just now, what's being typed for it stays. */
  const [wasOpen] = useState(!task.completed_at)
  const box = useRef<HTMLDivElement>(null)
  const nameRef = useRef<HTMLTextAreaElement>(null)
  /** Saved once, also when closing the window takes the cursor out of the name. */
  const nameTyped = useRef(false)
  const typeName = (name: string) => {
    nameTyped.current = true
    setTypedName(name)
  }
  const content = typedName ?? task.content
  const desc = typedDesc ?? task.description
  // What's added to the name works like in the add line: "tomorrow 3pm", "@errand".
  const { line, onKey, field, list } = useLine({ text: content, setText: typeName, input: nameRef, inside: task.project_id, was: task.content, noDate })
  const day = line.due?.due.date ?? task.due_date
  const close = () => {
    saveText()
    openTask(null)
  }
  // Inner editors and pop-ups handle Escape first and stop it.
  useDialogKeys(close)
  useEffect(() => {
    if (!box.current?.contains(document.activeElement)) box.current?.focus({ preventScroll: true })
  }, [])
  function saveText() {
    const patch: Partial<Task> = {}
    let description = desc
    if (nameTyped.current && line.content) {
      const { project, section, newSection, person, priority, deadline, due, labels } = line
      const { content, rest } = shortName(line.content)
      if (content !== task.content) patch.content = content
      description = [desc, rest].filter(Boolean).join('\n\n')
      if (due) Object.assign(patch, typedDue(task, due.due))
      if (deadline) patch.deadline = deadline
      if (priority) patch.priority = priority
      if (person) patch.assignee = person.email
      if (labels.length) patch.labels = [...new Set([...task.labels, ...labelIds(labels)])]
      if (project && project.id !== task.project_id) Object.assign(patch, { project_id: project.id, section_id: null, parent_id: null })
      if (section) patch.section_id = section.id
      if (newSection) patch.section_id = addSection({ name: newSection, project_id: project ? project.id : task.project_id }).id
      for (const r of remindersIn(line, day)) addReminder(task.id, r)
    }
    if (description !== task.description) patch.description = description
    if (Object.keys(patch).length) updateTask(task.id, patch)
    nameTyped.current = false
    setTypedName(null)
    setTypedDesc(null)
    setNoDate(false)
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
      <div ref={box} tabIndex={-1} className="dialog task-detail" style={{ outline: 'none' }} role="dialog" aria-modal="true" aria-label="Task" onKeyDown={(e) => trapTab(e, box.current)}>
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
            {(shut) => <TaskMenu task={task} close={shut} />}
          </Popover>
          <button type="button" className="icon" aria-label="Close" onClick={close}>
            ×
          </button>
        </header>
        <div className="detail-body">
          <div className="detail-main">
            <div className="detail-text">
            {/* Leaving the name saves it; going to "Not a date" below it isn't leaving. */}
            <div onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && saveText()}>
              <div className="detail-title">
                <CheckCircle task={task} onToggle={(forever) => (task.completed_at ? uncompleteTask(task.id) : forever ? completeForever(task.id) : completeTask(task.id))} />
                <div className="suggest-box">
                  <textarea
                    ref={nameRef}
                    className={`title-input ${task.completed_at ? 'struck' : ''}`}
                    value={content}
                    rows={1}
                    {...field}
                    aria-label="Task name"
                    onChange={(e) => typeName(e.target.value.replace(/\n/g, ' '))}
                    onKeyDown={(e) => {
                      if (onKey(e)) return
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        e.currentTarget.blur()
                      }
                    }}
                  />
                  {list}
                </div>
              </div>
              {typedName !== null && (
                <Detected
                  all
                  text={content}
                  line={line}
                  day={day}
                  time={line.due ? typedDue(task, line.due.due).due_time : task.due_time}
                  onNotDate={() => {
                    setNoDate(true)
                    nameRef.current?.focus()
                  }}
                />
              )}
            </div>
            <textarea
              className="desc-input"
              placeholder="Description"
              aria-label="Description"
              value={desc}
              rows={Math.min(12, Math.max(3, desc.split('\n').length + 1))}
              onChange={(e) => setTypedDesc(e.target.value)}
              onBlur={saveText}
            />
            <LinksIn text={`${content}\n${desc}`} />
            </div>
            <div className="subtasks">
              <h3>
                Sub-tasks {kids.length > 0 && <span className="muted">{doneKids.length}/{kids.length}</span>}
              </h3>
              <div role="list">
                <TaskTree tasks={openKids} />
              </div>
              {(wasOpen || !task.completed_at) && (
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
            <Comments taskId={task.id} focus={(state as { comment?: boolean } | null)?.comment} />
          </div>
          <aside className="detail-side">
            <div className="field wide">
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
              <span className="field-label">Deadline</span>
              <Popover className="field-btn" align="right" button={task.deadline ? <DeadlineChip task={task} /> : <span className="muted">No deadline</span>}>
                {(c) => <DuePanel dayOnly value={{ ...NO_DUE, due_date: task.deadline }} onChange={(v) => updateTask(task.id, { deadline: v.due_date })} close={c} />}
              </Popover>
            </div>
            <div className="field">
              <span className="field-label">Reminders</span>
              <TaskReminders task={task} />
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
            <div className="field wide muted small">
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
  const { quickAdd } = useTasks()
  return quickAdd.open ? <QuickAdd /> : null
}

function QuickAdd() {
  const { quickAdd, closeQuickAdd } = useTasks()
  const [typed, setTyped] = useState(false)
  const close = useAskToClose(typed, closeQuickAdd)
  useDialogKeys(() => void close())
  return (
    <div className="dialog-backdrop top" onMouseDown={(e) => e.target === e.currentTarget && void close()}>
      <div className="dialog quick-add" role="dialog" aria-modal="true" aria-label="Quick add">
        <TaskEditor defaults={quickAdd.defaults} onClose={closeQuickAdd} onTyped={setTyped} keepOpen={false} />
      </div>
    </div>
  )
}
