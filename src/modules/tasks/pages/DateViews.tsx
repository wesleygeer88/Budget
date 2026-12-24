import { useState, type ReactNode } from 'react'
import { Popover } from '../../../core/Popover'
import { groupTasks, isNow } from '../lib/arrange'
import { addDays, dayHeading, formatDue, MONTH_NAMES, todayLocal, WEEKDAY_NAMES, weekday } from '../lib/dates'
import type { FilterList } from '../lib/filter'
import type { Task } from '../lib/model'
import { useTasks } from '../lib/store'
import { DuePanel, moveTo, NO_DUE } from '../components/bits'
import { GoalRing } from '../components/Goals'
import { TaskPage, type Block } from '../components/TaskPage'

/** What's late, with a way to move all of it to another day. */
function useOverdue(): Block[] {
  const { open, today, updateTasks } = useTasks()
  const tasks = open.filter((t) => t.due_date && t.due_date < today)
  if (!tasks.length) return []
  const n = `${tasks.length} task${tasks.length === 1 ? '' : 's'}`
  const actions = (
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
  )
  return [{ key: 'overdue', title: 'Overdue', tasks, actions }]
}

const longDate = (d: string) => `${WEEKDAY_NAMES[weekday(d)].slice(0, 3)} ${MONTH_NAMES[+d.slice(5, 7) - 1]} ${+d.slice(8)}`

export function TodayView() {
  const { data, open, projects, today, viewOf } = useTasks()
  const overdue = useOverdue()
  const { group, layout } = viewOf('today')
  // A task planned for later shows today too once its deadline is here.
  const due = open.filter((t) => isNow(t, today) && !(t.due_date && t.due_date < today))
  const n = due.length + (overdue[0]?.tasks.length ?? 0)
  const doneToday = data.completions.filter((c) => todayLocal(new Date(c.completed_at)) === today).length
  const add = { due_date: today }
  const parts: Block[] =
    group === 'none'
      ? [{ key: 'today', title: overdue.length ? `${longDate(today)} · Today` : '', column: 'Today', tasks: due, add, drop: () => add }]
      : groupTasks(due, group, { data, projects, today, all: layout === 'board' }).map((g) => ({ ...g, add: { ...add, ...g.add } }))
  return (
    <TaskPage
      view="today"
      title="Today"
      count={`${n} to do${doneToday ? ` · ${doneToday} done` : ''}`}
      aside={<GoalRing />}
      usual="Time, then priority"
      groups={['priority', 'label', 'person', 'project']}
      blocks={[...overdue, ...parts]}
      empty={n ? null : { title: 'Nothing due today', hint: 'Enjoy it, or plan ahead in Upcoming.' }}
    />
  )
}

export function UpcomingView() {
  const { open, today } = useTasks()
  const [days, setDays] = useState(14)
  const overdue = useOverdue()
  const end = addDays(today, days)
  const later = open.filter((t) => t.due_date && t.due_date >= end)
  return (
    <TaskPage
      view="upcoming"
      title="Upcoming"
      usual="Time, then priority"
      blocks={[
        ...overdue,
        ...Array.from({ length: days }, (_, i) => addDays(today, i)).map((d) => ({
          key: d,
          title: dayHeading(d, today),
          tasks: open.filter((t) => t.due_date === d),
          add: { due_date: d },
          drop: () => ({ due_date: d }),
        })),
        ...(later.length ? [{ key: 'later', title: 'Later', tasks: later }] : []),
      ]}
      after={
        <>
          <button type="button" className="add-section" onClick={() => setDays((n) => n + 14)}>
            <span>Show 2 more weeks</span>
          </button>
          <p className="hint">Tip: drag a task onto another day to move it. {days} days shown.</p>
        </>
      }
    />
  )
}

/** Tasks that belong together some other way than by project: a label, a filter, assigned to me. */
export function Lists({ view, title, hint, menu, lists, empty }: { view: string; title: string; hint?: string; menu?: ReactNode; lists: FilterList[]; empty: string }) {
  const { data, open, projects, today, viewOf } = useTasks()
  const { group, layout, done } = viewOf(view)
  const shown = done ? [...open, ...data.tasks.filter((t) => t.completed_at)] : open
  const found = lists.map((l) => ({ ...l, tasks: shown.filter(l.match) }))
  const total = new Set(found.flatMap((l) => l.tasks.filter((t) => !t.completed_at))).size
  const blocks: Block[] =
    found.length === 1 && group !== 'none'
      ? groupTasks(found[0].tasks, group, { data, projects, today, all: layout === 'board' }).map((g) => ({ ...g, add: { ...found[0].defaults, ...g.add } }))
      : found.map((l, i) => ({ key: String(i), title: found.length > 1 ? l.title : '', column: title, tasks: l.tasks, add: l.defaults }))
  return (
    <TaskPage
      view={view}
      title={title}
      count={total || ''}
      below={hint && <p className="muted small query">{hint}</p>}
      menu={menu}
      usual="Date, then priority"
      groups={lists.length === 1 ? ['date', 'deadline', 'priority', 'label', 'person', 'project'] : undefined}
      canShowDone
      blocks={blocks}
      empty={total ? null : { title: empty }}
    />
  )
}

/** One such list. */
export function FilterView({ filter, defaults, ...page }: { view: string; title: string; filter: (t: Task) => boolean; empty: string; defaults?: Partial<Task>; menu?: ReactNode }) {
  return <Lists {...page} lists={[{ title: '', match: filter, defaults: defaults ?? {} }]} />
}
