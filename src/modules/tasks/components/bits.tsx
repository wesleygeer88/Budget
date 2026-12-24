import { useState } from 'react'
import { DateInput } from '../../../core/DateInput'
import { describeRecurrence, formatDate, formatDue, parseDue, addDays, weekday, type Due } from '../lib/dates'
import { colorHex, type Priority, type Task } from '../lib/model'
import { useTasks } from '../lib/store'

export const PRIORITY_COLOR: Record<Priority, string> = { 1: 'var(--p1)', 2: 'var(--p2)', 3: 'var(--p3)', 4: 'var(--muted)' }

export function Flag({ p }: { p: Priority }) {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden style={{ color: PRIORITY_COLOR[p] }}>
      <path d="M3 1.5v13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M3.5 2.5h8.5l-2 3.5 2 3.5H3.5z" fill={p === 4 ? 'none' : 'currentColor'} stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
    </svg>
  )
}

export function Dot({ color }: { color: string }) {
  return <span className="dot" style={{ background: colorHex(color) }} aria-hidden />
}

/** The last time a task was checked off, and where. */
let lastCheck = { at: -Infinity, x: 0, y: 0 }
/** Its row goes away and the next one takes its place, so the second half of a double tap would check that one off too. */
function halfOfDoubleTap(e: MouseEvent) {
  const { at, x, y } = lastCheck
  // Pressed with the keyboard, it isn't anywhere.
  if (e.detail && e.timeStamp - at < 300 && Math.hypot(e.clientX - x, e.clientY - y) < 32) return true
  lastCheck = { at: e.timeStamp, x: e.clientX, y: e.clientY }
  return false
}

/** The round check box. Shift + click checks a repeating task off forever. */
export function CheckCircle({ task, onToggle }: { task: Task; onToggle: (forever: boolean) => void }) {
  return (
    <button
      type="button"
      className={`check p${task.priority} ${task.completed_at ? 'done' : ''}`}
      aria-label={task.completed_at ? 'Mark not done' : 'Complete task'}
      title={task.completed_at ? 'Mark not done' : 'Complete'}
      onClick={(e) => {
        e.stopPropagation()
        if (!halfOfDoubleTap(e.nativeEvent)) onToggle(e.shiftKey && !!task.recurrence)
      }}
    >
      <svg viewBox="0 0 16 16" aria-hidden>
        <path d="M4.5 8.2l2.3 2.3 4.7-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  )
}

export function DueChip({ task }: { task: Pick<Task, 'due_date' | 'due_time' | 'recurrence'> }) {
  const { today } = useTasks()
  if (!task.due_date) return null
  const { label, tone } = formatDue(task.due_date, task.due_time, today)
  return (
    <span className={`due due-${tone}`}>
      <CalendarIcon />
      {label}
      {task.recurrence && <span title="Repeats" aria-label="repeats"> ↻</span>}
    </span>
  )
}

/** The day it has to be done by, red once that's today or past. */
export function DeadlineChip({ task }: { task: Pick<Task, 'deadline' | 'completed_at'> }) {
  const { today } = useTasks()
  if (!task.deadline) return null
  return (
    <span className={`due ${task.deadline <= today && !task.completed_at ? 'due-overdue' : ''}`} title="Deadline">
      <DeadlineIcon /> by {formatDate(task.deadline, today).replace(/^(?:Today|Tomorrow|Yesterday)$/, (w) => w.toLowerCase())}
    </span>
  )
}

export function DeadlineIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden>
      <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <circle cx="8" cy="8" r="2.2" fill="currentColor" />
    </svg>
  )
}

export function BellIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden>
      <path d="M3.5 11.5V7a4.5 4.5 0 0 1 9 0v4.5l1 1h-11z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M6.5 14.5h3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  )
}

export function CalendarIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden>
      <rect x="2" y="3" width="12" height="11" rx="2" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  )
}

export function Initials({ email }: { email: string }) {
  const { data } = useTasks()
  const name = data.people.find((p) => p.email === email)?.name ?? email
  return (
    <span className="avatar" title={`Assigned to ${name}`}>
      {name.slice(0, 1).toUpperCase()}
    </span>
  )
}

export type DueValue = Pick<Task, 'due_date' | 'due_time' | 'due_string' | 'recurrence'>
export const NO_DUE: DueValue = { due_date: null, due_time: null, due_string: null, recurrence: null }

export const dueFrom = (d: Due): DueValue => ({
  due_date: d.date,
  due_time: d.time ?? null,
  due_string: d.recurrence ? d.string : null,
  recurrence: d.recurrence ?? null,
})
/** What a typed date does to a task that has one: just a day moves a repeating one this once, and it still repeats. */
export const typedDue = (was: DueValue, d: Due): DueValue =>
  was.recurrence && !d.recurrence ? { due_date: d.date, due_time: d.time ?? was.due_time, due_string: was.due_string, recurrence: was.recurrence } : dueFrom(d)

/** What picking a date for several tasks at once changes on each: they keep their own time and how they repeat. */
export const moveTo = (v: DueValue): Partial<Task> =>
  v.due_date ? { due_date: v.due_date, ...(v.due_time ? { due_time: v.due_time } : {}), ...(v.recurrence ? { recurrence: v.recurrence, due_string: v.due_string } : {}) } : NO_DUE

/**
 * Pick a date: type it ("every other fri at 9"), or use the shortcuts and calendar. `several`: for more than one task.
 * `dayOnly`: just a day, without a time or repeating (a deadline).
 */
export function DuePanel({ value, onChange, close, several, dayOnly }: { value: DueValue; onChange: (v: DueValue) => void; close: () => void; several?: boolean; dayOnly?: boolean }) {
  const { today } = useTasks()
  const [text, setText] = useState(value.due_string ?? '')
  const typed = text.trim() ? parseDue(text, today) : null
  const parsed = dayOnly && (typed?.recurrence || typed?.time) ? null : typed
  /** Just a day typed for a task that repeats: it moves this once. */
  const once = !!parsed && !parsed.recurrence && !!value.recurrence
  const set = ({ due_date, due_time, due_string, recurrence }: DueValue) => {
    onChange({ due_date, due_time, due_string, recurrence })
    close()
  }
  const change = (part: Partial<DueValue>) => {
    const { due_date, due_time, due_string, recurrence } = value
    onChange({ due_date, due_time, due_string, recurrence, ...part })
  }
  const sat = addDays(today, (6 - weekday(today) + 7) % 7 || 7)
  const mon = addDays(today, (1 - weekday(today) + 7) % 7 || 7)
  const shortcuts: [string, string][] = [
    ['Today', today],
    ['Tomorrow', addDays(today, 1)],
    ['This weekend', weekday(today) === 6 || weekday(today) === 0 ? today : sat],
    ['Next week', mon],
  ]
  return (
    <div className="due-panel">
      <input
        autoFocus
        placeholder={dayOnly ? 'Type a day, e.g. apr 15' : 'Type a date, e.g. fri 5pm, every mon'}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            if (parsed) set(typedDue(value, parsed))
          }
        }}
      />
      {text.trim() && (
        <div className={`due-preview ${parsed ? '' : 'none'}`}>
          {parsed ? (
            <>
              {formatDue(parsed.date, parsed.time, today).label}
              {parsed.recurrence && <span className="muted"> · {describeRecurrence(parsed.recurrence)}</span>}
              {once && <span className="muted"> · then still {value.due_string || describeRecurrence(value.recurrence!)}</span>}
            </>
          ) : (
            "Didn't catch a date"
          )}
        </div>
      )}
      <div className="due-shortcuts">
        {/* A repeating task moves just this once; it still repeats. */}
        {shortcuts.map(([label, d]) => (
          <button type="button" key={label} onClick={() => set({ ...value, due_date: d })}>
            <span>{label}</span>
            <span className="muted small">{formatDue(d, null, today).label === label ? '' : formatDue(d, null, today).label}</span>
          </button>
        ))}
        {(value.due_date || several) && (
          <button type="button" onClick={() => set(NO_DUE)}>
            <span>{dayOnly ? 'No deadline' : 'No date'}</span>
          </button>
        )}
      </div>
      <div className="due-manual">
        <DateInput aria-label="Date" value={value.due_date ?? ''} onChange={(d) => d && change({ due_date: d })} />
        {!several && !dayOnly && (
          <input
            type="time"
            aria-label="Time"
            value={value.due_time ?? ''}
            disabled={!value.due_date}
            onChange={(e) => change({ due_time: e.target.value || null })}
          />
        )}
      </div>
      {value.recurrence && (
        <div className="muted small">
          Repeats {value.due_string || describeRecurrence(value.recurrence)}.{' '}
          <button type="button" className="link" onClick={() => change({ recurrence: null, due_string: null })}>
            Stop repeating
          </button>
        </div>
      )}
    </div>
  )
}

export function PriorityPanel({ value, onChange, close }: { value: Priority | null; onChange: (p: Priority) => void; close: () => void }) {
  return (
    <div className="menu">
      {([1, 2, 3, 4] as Priority[]).map((p) => (
        <button
          type="button"
          key={p}
          className={p === value ? 'on' : ''}
          onClick={() => {
            onChange(p)
            close()
          }}
        >
          <Flag p={p} /> Priority {p}
        </button>
      ))}
    </div>
  )
}

export function LabelPanel({ value, onChange }: { value: string[]; onChange: (ids: string[]) => void }) {
  const { data, addLabel } = useTasks()
  const [q, setQ] = useState('')
  const shown = data.labels.filter((l) => l.name.toLowerCase().includes(q.toLowerCase()))
  const exact = data.labels.some((l) => l.name.toLowerCase() === q.trim().toLowerCase())
  return (
    <div className="menu">
      <input autoFocus placeholder="Type a label" value={q} onChange={(e) => setQ(e.target.value)} />
      {shown.map((l) => (
        <label key={l.id} className="menu-check">
          <input
            type="checkbox"
            checked={value.includes(l.id)}
            onChange={(e) => onChange(e.target.checked ? [...value, l.id] : value.filter((x) => x !== l.id))}
          />
          <Dot color={l.color} /> {l.name}
        </label>
      ))}
      {q.trim() && !exact && (
        <button
          type="button"
          onClick={() => {
            const l = addLabel(q.trim())
            onChange([...value, l.id])
            setQ('')
          }}
        >
          + Create “{q.trim()}”
        </button>
      )}
      {!data.labels.length && !q && <div className="muted small">No labels yet. Type to create one.</div>}
    </div>
  )
}

/** Inbox, every project and their sections, for a select. Values are "projectId|sectionId". */
export function PlaceOptions() {
  const { data, projects } = useTasks()
  return [null, ...projects].map((p) => {
    const id = p?.project.id ?? null
    const name = p?.project.name ?? 'Inbox'
    const inset = '\u00a0\u00a0'.repeat(p?.depth ?? 0)
    return [
      <option key={id} value={`${id ?? ''}|`}>
        {p ? `${inset}# ${name}` : name}
      </option>,
      ...data.sections
        .filter((s) => s.project_id === id)
        .sort((a, b) => a.position - b.position)
        .map((s) => (
          <option key={s.id} value={`${id ?? ''}|${s.id}`}>
            {inset}
            {name} / {s.name}
          </option>
        )),
    ]
  })
}

/** Project (and section) picker as one select. */
export function ProjectSelect({
  projectId,
  sectionId,
  onChange,
  className,
}: {
  projectId: string | null
  sectionId: string | null
  onChange: (projectId: string | null, sectionId: string | null) => void
  className?: string
}) {
  const { data, projects } = useTasks()
  const archived = projectId && !projects.some((p) => p.project.id === projectId) ? data.projects.find((p) => p.id === projectId) : undefined
  return (
    <select
      className={className}
      aria-label="Project"
      value={archived ? 'archived' : `${projectId ?? ''}|${sectionId ?? ''}`}
      onChange={(e) => {
        const [p, s] = e.target.value.split('|')
        onChange(p || null, s || null)
      }}
    >
      {archived && (
        <option value="archived" disabled>
          {archived.name} (archived)
        </option>
      )}
      <PlaceOptions />
    </select>
  )
}

export function AssigneeSelect({ value, onChange, className }: { value: string | null; onChange: (v: string | null) => void; className?: string }) {
  const { data } = useTasks()
  return (
    <select className={className} aria-label="Assignee" value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
      <option value="">Unassigned</option>
      {data.people.map((p) => (
        <option key={p.email} value={p.email}>
          {p.name}
          {p.email === data.me ? ' (me)' : ''}
        </option>
      ))}
    </select>
  )
}
