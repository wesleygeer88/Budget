import { useMemo, useRef, useState } from 'react'
import { describeRecurrence, formatDue } from '../lib/dates'
import type { Priority, Task } from '../lib/model'
import { matchByName, parseQuickAdd } from '../lib/quickAdd'
import { useTasks } from '../lib/store'
import {
  AssigneeSelect,
  CalendarIcon,
  DuePanel,
  Flag,
  LabelPanel,
  NO_DUE,
  Popover,
  PriorityPanel,
  ProjectSelect,
  dueFrom,
  type DueValue,
} from './bits'

/**
 * Add-a-task form. The name line understands dates ("tomorrow 5pm", "every mon"),
 * #project, /section, @label, p1-p4 and +person, like a quick-add bar.
 */
export function TaskEditor({
  defaults,
  onClose,
  keepOpen = true,
  autoFocus = true,
  submitLabel = 'Add task',
}: {
  defaults?: Partial<Task>
  onClose: () => void
  keepOpen?: boolean
  autoFocus?: boolean
  submitLabel?: string
}) {
  const { data, today, addTask, labelIds, addSection } = useTasks()
  const [text, setText] = useState('')
  const [description, setDescription] = useState('')
  const [noDate, setNoDate] = useState(false)
  // Choices made with the buttons; typed syntax wins over the defaults but not over these.
  const [due, setDue] = useState<DueValue | null>(null)
  const [priority, setPriority] = useState<Priority | null>(null)
  const [labels, setLabels] = useState<string[] | null>(null)
  const [place, setPlace] = useState<{ project_id: string | null; section_id: string | null } | null>(null)
  const [assignee, setAssignee] = useState<string | null | undefined>(undefined)
  const inputRef = useRef<HTMLInputElement>(null)

  const q = useMemo(() => parseQuickAdd(text, today, { noDate }), [text, today, noDate])
  const typedProject = q.project ? matchByName(data.projects.filter((p) => !p.archived), q.project) : undefined
  const projectId = place ? place.project_id : typedProject ? typedProject.id : (defaults?.project_id ?? null)
  const typedSection = q.section ? matchByName(data.sections.filter((s) => s.project_id === projectId), q.section) : undefined
  const sectionId = place ? place.section_id : typedSection ? typedSection.id : typedProject ? null : (defaults?.section_id ?? null)
  const typedPerson = q.assignee ? matchByName(data.people, q.assignee) : undefined

  const effDue: DueValue = due ?? (q.due ? dueFrom(q.due.due) : defaults?.due_date ? { ...NO_DUE, due_date: defaults.due_date } : NO_DUE)
  const effPriority: Priority = priority ?? q.priority ?? defaults?.priority ?? 4
  const typedLabelNames = q.labels
  const existingLabelIds = labels ?? defaults?.labels ?? []
  const effAssignee = assignee !== undefined ? assignee : typedPerson ? typedPerson.email : (defaults?.assignee ?? null)

  const reset = () => {
    setText('')
    setDescription('')
    setNoDate(false)
    setDue(null)
    setPriority(null)
    setLabels(null)
    setAssignee(undefined)
    inputRef.current?.focus()
  }

  const submit = () => {
    const content = q.content.trim()
    if (!content) return
    let section = sectionId
    // "/New section" in a project creates it, like typing a new label does.
    if (q.section && !typedSection && !place) section = addSection({ name: q.section, project_id: projectId }).id
    const ids = [...new Set([...existingLabelIds, ...labelIds(typedLabelNames)])]
    addTask({
      content,
      description: description.trim(),
      project_id: projectId,
      section_id: section,
      parent_id: defaults?.parent_id ?? null,
      priority: effPriority,
      labels: ids,
      assignee: effAssignee,
      ...effDue,
    })
    if (keepOpen) reset()
    else onClose()
  }

  const labelName = (id: string) => data.labels.find((l) => l.id === id)?.name ?? '?'
  const allLabels = [...existingLabelIds.map(labelName), ...typedLabelNames]
  const unknownProject = q.project && !typedProject

  return (
    <form
      className="task-editor"
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          onClose()
        }
      }}
    >
      <input
        ref={inputRef}
        className="te-name"
        autoFocus={autoFocus}
        placeholder="Task name, e.g. Pay water bill tomorrow 5pm #Home @errand p1"
        value={text}
        onChange={(e) => setText(e.target.value)}
        aria-label="Task name"
      />
      <textarea
        className="te-desc"
        placeholder="Description"
        rows={1}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
            e.preventDefault()
            submit()
          }
        }}
      />
      {(q.due || unknownProject) && (
        <div className="te-detected">
          {q.due && !due && (
            <span className="detected">
              <CalendarIcon /> “{text.slice(q.due.start, q.due.end)}” → {formatDue(q.due.due.date, q.due.due.time, today).label}
              {q.due.due.recurrence && ` · ${describeRecurrence(q.due.due.recurrence)}`}
              <button type="button" className="link" onClick={() => {
                  setNoDate(true)
                  inputRef.current?.focus()
                }}
                title="Keep these words in the name">
                Not a date
              </button>
            </span>
          )}
          {unknownProject && <span className="detected warn">No project named “{q.project}”</span>}
        </div>
      )}
      <div className="te-chips">
        <Popover
          button={
            <>
              <CalendarIcon /> {effDue.due_date ? formatDue(effDue.due_date, effDue.due_time, today).label : 'Date'}
              {effDue.recurrence && ' ↻'}
            </>
          }
          className={`chip-btn ${effDue.due_date ? 'set' : ''}`}
        >
          {(close) => <DuePanel value={effDue} onChange={(v) => setDue(v)} close={close} />}
        </Popover>
        <Popover
          button={
            <>
              <Flag p={effPriority} /> {effPriority === 4 ? 'Priority' : `P${effPriority}`}
            </>
          }
          className={`chip-btn ${effPriority !== 4 ? 'set' : ''}`}
        >
          {(close) => <PriorityPanel value={effPriority} onChange={setPriority} close={close} />}
        </Popover>
        <Popover button={<>@ {allLabels.length ? allLabels.join(', ') : 'Labels'}</>} className={`chip-btn ${allLabels.length ? 'set' : ''}`}>
          {() => <LabelPanel value={existingLabelIds} onChange={setLabels} />}
        </Popover>
        <AssigneeSelect className="chip-select" value={effAssignee} onChange={setAssignee} />
      </div>
      <div className="te-foot">
        <ProjectSelect
          className="chip-select"
          projectId={projectId}
          sectionId={sectionId}
          onChange={(p, s) => setPlace({ project_id: p, section_id: s })}
        />
        <span className="spacer" />
        <button type="button" onClick={onClose}>
          Cancel
        </button>
        <button type="submit" className="primary" disabled={!q.content.trim()}>
          {submitLabel}
        </button>
      </div>
    </form>
  )
}

/** "+ Add task" line that turns into the editor. */
export function AddTaskLine({ defaults, label = 'Add task' }: { defaults?: Partial<Task>; label?: string }) {
  const [open, setOpen] = useState(false)
  if (open) return <TaskEditor defaults={defaults} onClose={() => setOpen(false)} />
  return (
    <button type="button" className="add-line" onClick={() => setOpen(true)}>
      <span className="plus">+</span> {label}
    </button>
  )
}
