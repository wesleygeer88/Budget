import { useEffect, useRef, useState, type ReactNode } from 'react'
import { describeRecurrence, formatDue, parseDue, addDays, weekday, type Due } from '../lib/dates'
import { colorHex, type Priority, type Task } from '../lib/model'
import { useTasks } from '../lib/store'

/** A button that opens a small floating panel; closes on outside click or Escape. */
export function Popover({
  button,
  children,
  className,
  title,
  align = 'left',
}: {
  button: ReactNode
  children: (close: () => void) => ReactNode
  className?: string
  title?: string
  align?: 'left' | 'right'
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [open])
  return (
    <span className="pop-wrap" ref={ref}>
      <button type="button" className={className ?? 'chip-btn'} title={title} aria-label={title} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {button}
      </button>
      {open && <div className={`popover ${align}`}>{children(() => setOpen(false))}</div>}
    </span>
  )
}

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

export function CheckCircle({ task, onToggle }: { task: Task; onToggle: () => void }) {
  return (
    <button
      type="button"
      className={`check p${task.priority} ${task.completed_at ? 'done' : ''}`}
      aria-label={task.completed_at ? 'Mark not done' : 'Complete task'}
      title={task.completed_at ? 'Mark not done' : 'Complete'}
      onClick={(e) => {
        e.stopPropagation()
        onToggle()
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

/** Pick a date: type it ("every other fri at 9"), or use the shortcuts and calendar. */
export function DuePanel({ value, onChange, close }: { value: DueValue; onChange: (v: DueValue) => void; close: () => void }) {
  const { today } = useTasks()
  const [text, setText] = useState(value.due_string ?? '')
  const parsed = text.trim() ? parseDue(text, today) : null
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
        placeholder="Type a date, e.g. fri 5pm, every mon"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            if (parsed) set(dueFrom(parsed))
          }
        }}
      />
      {text.trim() && (
        <div className={`due-preview ${parsed ? '' : 'none'}`}>
          {parsed ? (
            <>
              {formatDue(parsed.date, parsed.time, today).label}
              {parsed.recurrence && <span className="muted"> · {describeRecurrence(parsed.recurrence)}</span>}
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
        {value.due_date && (
          <button type="button" onClick={() => set(NO_DUE)}>
            <span>No date</span>
          </button>
        )}
      </div>
      <div className="due-manual">
        <input
          type="date"
          aria-label="Date"
          value={value.due_date ?? ''}
          onChange={(e) => e.target.value && change({ due_date: e.target.value })}
        />
        <input
          type="time"
          aria-label="Time"
          value={value.due_time ?? ''}
          disabled={!value.due_date}
          onChange={(e) => change({ due_time: e.target.value || null })}
        />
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

export function PriorityPanel({ value, onChange, close }: { value: Priority; onChange: (p: Priority) => void; close: () => void }) {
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

/** Project (and section) picker as one select: values are "projectId|sectionId". */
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
  const { data } = useTasks()
  const projects = data.projects.filter((p) => !p.archived)
  const opts = (pid: string | null) => data.sections.filter((s) => s.project_id === pid).sort((a, b) => a.position - b.position)
  return (
    <select
      className={className}
      aria-label="Project"
      value={`${projectId ?? ''}|${sectionId ?? ''}`}
      onChange={(e) => {
        const [p, s] = e.target.value.split('|')
        onChange(p || null, s || null)
      }}
    >
      <option value="|">Inbox</option>
      {opts(null).map((s) => (
        <option key={s.id} value={`|${s.id}`}>
          Inbox / {s.name}
        </option>
      ))}
      {projects.map((p) => [
        <option key={p.id} value={`${p.id}|`}>
          # {p.name}
        </option>,
        ...opts(p.id).map((s) => (
          <option key={s.id} value={`${p.id}|${s.id}`}>
            {p.name} / {s.name}
          </option>
        )),
      ])}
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
