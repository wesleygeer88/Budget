import { useState, type ReactNode } from 'react'
import { Popover } from '../../../core/Popover'
import { addDays, dayHeading, daysBetween, formatDue, MONTH_NAMES, WEEKDAY_NAMES, weekday } from '../lib/dates'
import type { FilterList } from '../lib/filter'
import type { Task } from '../lib/model'
import { byDue, useTasks } from '../lib/store'
import { DuePanel, moveTo, NO_DUE } from '../components/bits'
import { SelectButton } from '../components/SelectBar'
import { DropZone, EmptyState, TaskRow } from '../components/TaskList'
import { AddTaskLine } from '../components/TaskEditor'

/** Tasks one after another, each with its project. */
export function FlatList({ tasks }: { tasks: Task[] }) {
  const { data } = useTasks()
  return (
    <div role="list">
      {tasks.map((t) => {
        const kids = data.tasks.filter((c) => c.parent_id === t.id)
        return (
          <TaskRow
            key={t.id}
            task={t}
            showProject
            draggable
            childStats={kids.length ? { open: kids.filter((k) => !k.completed_at).length, total: kids.length } : undefined}
          />
        )
      })}
    </div>
  )
}

function Overdue({ tasks }: { tasks: Task[] }) {
  const { today, updateTasks } = useTasks()
  if (!tasks.length) return null
  const n = `${tasks.length} task${tasks.length === 1 ? '' : 's'}`
  return (
    <section className="task-group">
      <header className="section-head">
        <h2>Overdue</h2>
        <span className="muted small">{tasks.length}</span>
        <Popover button="Reschedule" className="link small" align="right">
          {(close) => (
            <DuePanel
              several
              value={NO_DUE}
              close={close}
              onChange={(v) =>
                updateTasks(
                  tasks.map((t) => t.id),
                  () => moveTo(v),
                  v.due_date ? `${n} moved to ${formatDue(v.due_date, v.due_time, today).label}` : `${n} without a date now`,
                )
              }
            />
          )}
        </Popover>
      </header>
      <FlatList tasks={tasks} />
    </section>
  )
}

const longDate = (d: string) => `${WEEKDAY_NAMES[weekday(d)].slice(0, 3)} ${MONTH_NAMES[+d.slice(5, 7) - 1]} ${+d.slice(8)}`

export function TodayView() {
  const { data, open: all, today } = useTasks()
  const open = all.filter((t) => t.due_date)
  const overdue = open.filter((t) => t.due_date! < today).sort(byDue)
  const due = open.filter((t) => t.due_date === today).sort(byDue)
  const doneToday = data.completions.filter((c) => isLocalToday(c.completed_at, today)).length
  return (
    <div className="tasks-page">
      <header className="tasks-head">
        <h1>Today</h1>
        <span className="muted small">
          {overdue.length + due.length} to do{doneToday ? ` · ${doneToday} done` : ''}
        </span>
        <span className="head-actions">
          <SelectButton />
        </span>
      </header>
      <Overdue tasks={overdue} />
      <section className="task-group">
        {overdue.length > 0 && (
          <header className="section-head">
            <h2>{longDate(today)} · Today</h2>
          </header>
        )}
        <FlatList tasks={due} />
        <AddTaskLine defaults={{ due_date: today }} />
      </section>
      {!overdue.length && !due.length && <EmptyState title="Nothing due today" hint="Enjoy it, or plan ahead in Upcoming." />}
    </div>
  )
}

const isLocalToday = (iso: string, today: string) => {
  const d = new Date(iso)
  const local = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  return local === today
}

export function UpcomingView() {
  const { data, open: all, today, updateTask } = useTasks()
  const [days, setDays] = useState(14)
  const open = all.filter((t) => t.due_date)
  const overdue = open.filter((t) => t.due_date! < today).sort(byDue)
  const end = addDays(today, days)
  const later = open.filter((t) => t.due_date! >= end).sort(byDue)
  const dates = Array.from({ length: days }, (_, i) => addDays(today, i))
  return (
    <div className="tasks-page">
      <header className="tasks-head">
        <h1>Upcoming</h1>
        <span className="head-actions">
          <SelectButton />
        </span>
      </header>
      <Overdue tasks={overdue} />
      {dates.map((d) => {
        const list = open.filter((t) => t.due_date === d).sort(byDue)
        return (
          <DropZone
            key={d}
            className="task-group day"
            onDropTask={(id) => {
              const t = data.tasks.find((x) => x.id === id)
              if (t && t.due_date !== d) updateTask(id, { due_date: d })
            }}
          >
            <header className="section-head">
              <h2>{dayHeading(d, today)}</h2>
              {list.length > 0 && <span className="muted small">{list.length}</span>}
            </header>
            <FlatList tasks={list} />
            <AddTaskLine defaults={{ due_date: d }} />
          </DropZone>
        )
      })}
      <button type="button" className="add-section" onClick={() => setDays((n) => n + 14)}>
        <span>Show 2 more weeks</span>
      </button>
      {later.length > 0 && (
        <section className="task-group">
          <header className="section-head">
            <h2>Later</h2>
            <span className="muted small">{later.length}</span>
          </header>
          <FlatList tasks={later} />
        </section>
      )}
      <p className="hint">Tip: drag a task onto another day to move it. {daysBetween(today, end)} days shown.</p>
    </div>
  )
}

/** Tasks that belong together some other way than by project, in order of date: a label, assigned to me. */
export function FilterView({ title, filter, empty, defaults, menu }: { title: string; filter: (t: Task) => boolean; empty: string; defaults?: Partial<Task>; menu?: ReactNode }) {
  return <Lists title={title} menu={menu} lists={[{ title: '', match: filter, defaults: defaults ?? {} }]} empty={empty} />
}

/** One or more lists of tasks under one title. */
export function Lists({ title, hint, menu, lists, empty }: { title: string; hint?: string; menu?: ReactNode; lists: FilterList[]; empty: string }) {
  const { open } = useTasks()
  const found = lists.map((l) => ({ ...l, tasks: open.filter(l.match).sort(byDue) }))
  const total = new Set(found.flatMap((l) => l.tasks)).size
  return (
    <div className="tasks-page">
      <header className="tasks-head">
        <h1>{title}</h1>
        <span className="muted small">{total || ''}</span>
        <span className="head-actions">
          <SelectButton />
          {menu}
        </span>
      </header>
      {hint && <p className="muted small query">{hint}</p>}
      {found.map((l, i) => (
        <section key={i} className="task-group">
          {found.length > 1 && (
            <header className="section-head">
              <h2>{l.title}</h2>
              <span className="muted small">{l.tasks.length || ''}</span>
            </header>
          )}
          <FlatList tasks={l.tasks} />
          <AddTaskLine defaults={l.defaults} />
        </section>
      ))}
      {!total && <EmptyState title={empty} />}
    </div>
  )
}
