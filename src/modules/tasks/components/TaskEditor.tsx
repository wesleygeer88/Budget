import { useMemo, useRef, useState } from 'react'
import { Popover } from '../../../core/Popover'
import { describeRecurrence, formatDate, formatDue } from '../lib/dates'
import type { Priority, Task } from '../lib/model'
import { listLines, matchByName, parseQuickAdd, type QuickParse } from '../lib/quickAdd'
import { parseReminder, reminderWords, type When } from '../lib/reminders'
import { useTasks } from '../lib/store'
import {
  AssigneeSelect,
  BellIcon,
  CalendarIcon,
  DeadlineIcon,
  DuePanel,
  Flag,
  LabelPanel,
  NO_DUE,
  PriorityPanel,
  ProjectSelect,
  dueFrom,
  type DueValue,
} from './bits'
import { ReminderButton } from './Reminders'

/**
 * Add-a-task form. The name line understands dates ("tomorrow 5pm", "every mon"),
 * #project, /section, @label, p1-p4, +person and !reminder, like a quick-add bar.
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
  const { data, projects, today, addTask, addReminder, labelIds, addSection } = useTasks()
  const [text, setText] = useState(defaults?.content ?? '')
  const [description, setDescription] = useState('')
  const [noDate, setNoDate] = useState(false)
  // Choices made with the buttons; typed syntax wins over the defaults but not over these.
  const [due, setDue] = useState<DueValue | null>(null)
  const [priority, setPriority] = useState<Priority | null>(null)
  const [labels, setLabels] = useState<string[] | null>(null)
  const [place, setPlace] = useState<{ project_id: string | null; section_id: string | null } | null>(null)
  const [assignee, setAssignee] = useState<string | null | undefined>(undefined)
  const [reminders, setReminders] = useState<When[]>([])
  /** Several lines were pasted: one task each, or all in one? */
  const [pasted, setPasted] = useState<string[] | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  /** What a typed line becomes, together with the buttons and the defaults. */
  const understand = (q: QuickParse) => {
    const typedProject = q.project ? matchByName(projects.map((p) => p.project), q.project) : undefined
    const projectId = place ? place.project_id : typedProject ? typedProject.id : (defaults?.project_id ?? null)
    const typedSection = q.section ? matchByName(data.sections.filter((s) => s.project_id === projectId), q.section) : undefined
    const sectionId = place ? place.section_id : typedSection ? typedSection.id : typedProject ? null : (defaults?.section_id ?? null)
    const typedPerson = q.assignee ? matchByName(data.people, q.assignee) : undefined
    return {
      typedProject,
      typedSection,
      projectId,
      sectionId,
      due: due ?? (q.due ? dueFrom(q.due.due) : defaults?.due_date ? { ...NO_DUE, due_date: defaults.due_date } : NO_DUE),
      priority: priority ?? q.priority ?? defaults?.priority ?? 4,
      assignee: assignee !== undefined ? assignee : typedPerson ? typedPerson.email : (defaults?.assignee ?? null),
    }
  }
  const q = useMemo(() => parseQuickAdd(text, today, { noDate }), [text, today, noDate])
  const { typedProject, projectId, sectionId, due: effDue, priority: effPriority, assignee: effAssignee } = understand(q)
  const typedLabelNames = q.labels
  /** The reminders typed with "!", for the day the task is on. */
  const remindersIn = (q: QuickParse, day: string | null) => q.reminders.flatMap((r) => parseReminder(r, day) ?? [])
  const existingLabelIds = labels ?? defaults?.labels ?? []

  const reset = () => {
    setText('')
    setDescription('')
    setNoDate(false)
    setDue(null)
    setPriority(null)
    setLabels(null)
    setAssignee(undefined)
    setReminders([])
    setPasted(null)
    inputRef.current?.focus()
  }

  const add = (q: QuickParse, position?: number) => {
    const u = understand(q)
    // "/New section" in a project creates it, like typing a new label does.
    const section = q.section && !u.typedSection && !place ? addSection({ name: q.section, project_id: u.projectId }).id : u.sectionId
    const task = addTask({
      content: q.content.trim(),
      description: description.trim(),
      project_id: u.projectId,
      section_id: section,
      parent_id: defaults?.parent_id ?? null,
      priority: u.priority,
      labels: [...new Set([...existingLabelIds, ...labelIds(q.labels)])],
      assignee: u.assignee,
      ...u.due,
      deadline: q.deadline ?? defaults?.deadline ?? null,
      ...(position === undefined ? {} : { position }),
    })
    for (const r of [...reminders, ...remindersIn(q, u.due.due_date)]) addReminder(task.id, r)
    return task
  }
  const done = () => {
    if (keepOpen) reset()
    else onClose()
  }
  const submit = () => {
    if (!q.content.trim()) return
    add(q)
    done()
  }
  const addEach = (lines: string[]) => {
    let position: number | undefined
    for (const line of lines) {
      const parsed = parseQuickAdd(line, today)
      if (parsed.content) position = add(parsed, position === undefined ? undefined : position + 1).position
    }
    done()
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
        onPaste={(e) => {
          const lines = listLines(e.clipboardData.getData('text/plain'))
          if (lines.length < 2) return
          e.preventDefault()
          setPasted(lines)
        }}
        aria-label="Task name"
      />
      {pasted && (
        <div className="te-pasted" role="group" aria-label="Pasted lines">
          <span>You pasted {pasted.length} lines.</span>
          <button type="button" className="primary small" autoFocus onClick={() => addEach(pasted)}>
            Add {pasted.length} tasks
          </button>
          <button
            type="button"
            className="small"
            onClick={() => {
              setText((t) => [t.trim(), ...pasted].filter(Boolean).join(' '))
              setPasted(null)
              inputRef.current?.focus()
            }}
          >
            Make it one task
          </button>
        </div>
      )}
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
      {(q.due || q.deadline || q.reminders.length > 0 || unknownProject) && (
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
          {q.deadline && (
            <span className="detected">
              <DeadlineIcon /> Deadline → {formatDate(q.deadline, today)}
            </span>
          )}
          {remindersIn(q, effDue.due_date).map((r, i) => (
            <span key={i} className={`detected ${r.at || effDue.due_time ? '' : 'warn'}`}>
              <BellIcon /> Reminder → {reminderWords(r, today)}
              {!r.at && !effDue.due_time && ', once the task has a time'}
            </span>
          ))}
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
        <ReminderButton
          className="chip-btn"
          empty="Reminder"
          task={{ ...effDue, assignee: effAssignee }}
          value={reminders}
          onAdd={(w) => setReminders([...reminders, w])}
          onRemove={(w) => setReminders(reminders.filter((r) => r !== w))}
        />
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
