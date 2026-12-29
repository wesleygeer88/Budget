import { useLayoutEffect, useRef, useState } from 'react'
import { useAskToClose, useToast } from '../../../core/feedback'
import { Popover } from '../../../core/Popover'
import { formatDue } from '../lib/dates'
import type { Priority, Task } from '../lib/model'
import { listLines, shortName } from '../lib/quickAdd'
import type { When } from '../lib/reminders'
import { useTasks } from '../lib/store'
import { AssigneeSelect, CalendarIcon, DuePanel, Flag, LabelPanel, NO_DUE, PriorityPanel, ProjectSelect, dueFrom, type DueValue } from './bits'
import { ReminderButton } from './Reminders'
import { Detected, remindersIn, useLine, type Line } from './useLine'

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
  onTyped,
}: {
  defaults?: Partial<Task>
  onClose: () => void
  keepOpen?: boolean
  autoFocus?: boolean
  submitLabel?: string
  /** Something was typed that isn't saved yet, or not any more. */
  onTyped?(typed: boolean): void
}) {
  const { data, today, addTask, addReminder, labelIds, addSection, sayAdded, openTask } = useTasks()
  const toast = useToast()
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
  const understand = (q: Line) => {
    const from = place ?? { project_id: defaults?.project_id ?? null, section_id: defaults?.section_id ?? null }
    return {
      projectId: q.project ? q.project.id : from.project_id,
      sectionId: q.section ? q.section.id : q.project ? null : from.section_id,
      due: due ?? (q.due ? dueFrom(q.due.due) : defaults?.due_date ? { ...NO_DUE, due_date: defaults.due_date } : NO_DUE),
      priority: priority ?? q.priority ?? defaults?.priority ?? 4,
      assignee: assignee !== undefined ? assignee : q.person ? q.person.email : (defaults?.assignee ?? null),
    }
  }
  const { line: q, read, onKey, field, list } = useLine({ text, setText, input: inputRef, inside: place ? place.project_id : (defaults?.project_id ?? null), noDate })
  const { projectId, sectionId, due: effDue, priority: effPriority, assignee: effAssignee } = understand(q)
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

  const add = (q: Line, position?: number) => {
    const u = understand(q)
    // "/New section" creates it, like typing a new label does.
    const section = q.newSection ? addSection({ name: q.newSection, project_id: u.projectId }).id : u.sectionId
    const { content, rest } = shortName(q.content.trim())
    const task = addTask({
      content,
      description: [description.trim(), rest].filter(Boolean).join('\n\n'),
      project_id: u.projectId,
      section_id: section,
      // In another project it isn't a sub-task of this one any more.
      parent_id: u.projectId === (defaults?.project_id ?? null) ? (defaults?.parent_id ?? null) : null,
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
  /** Say where it went, unless it's on the page. */
  const sayWhere = ({ id, project_id }: Task) =>
    setTimeout(() => {
      if (document.querySelector(`.task-row[data-task="${id}"]`)) return
      toast(`Added to ${data.projects.find((p) => p.id === project_id)?.name ?? 'Inbox'}`, { action: { label: 'Open', run: () => openTask(id) } })
    }, 100)
  const done = () => {
    if (keepOpen) reset()
    else onClose()
  }
  const submit = () => {
    if (!q.content.trim()) return
    sayWhere(add(q))
    done()
  }
  const addEach = (lines: string[]) => {
    const added: Task[] = []
    for (const line of lines) {
      const parsed = read(line)
      const last = added.at(-1)
      if (parsed.content) added.push(add(parsed, last && last.position + 1))
    }
    if (added.length) sayAdded(added.map((t) => t.id))
    done()
  }

  const typed = text !== (defaults?.content ?? '') || !!description.trim()
  const leave = useAskToClose(typed, onClose)
  // Before anything else can be pressed: a press next to the window right after typing must already ask.
  useLayoutEffect(() => onTyped?.(typed), [onTyped, typed])

  const labelName = (id: string) => data.labels.find((l) => l.id === id)?.name ?? '?'
  const allLabels = [...existingLabelIds.map(labelName), ...q.labels]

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
          void leave()
        }
      }}
    >
      <div className="suggest-box">
        <input
          ref={inputRef}
          className="te-name"
          autoFocus={autoFocus}
          placeholder="Task name, e.g. Pay water bill tomorrow 5pm #Home @errand p1"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => onKey(e) && e.stopPropagation()}
          onPaste={(e) => {
            const lines = listLines(e.clipboardData.getData('text/plain'))
            if (lines.length < 2) return
            e.preventDefault()
            setPasted(lines)
          }}
          {...field}
          aria-label="Task name"
        />
        {list}
      </div>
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
        aria-label="Description"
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
      <Detected
        text={text}
        line={q}
        day={effDue.due_date}
        time={effDue.due_time}
        onNotDate={
          due
            ? undefined
            : () => {
                setNoDate(true)
                inputRef.current?.focus()
              }
        }
      />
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
          onChange={(p, s) => {
            setPlace({ project_id: p, section_id: s })
            // Instead of the project or section that was typed.
            setText((t) => q.place.reduce((t, word) => t.replace(word, '').replace(/ {2,}/g, ' '), t))
          }}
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
