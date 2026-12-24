import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { dialogOpen } from '../../../core/dialogKeys'
import { Popover } from '../../../core/Popover'
import { formatDue } from '../lib/dates'
import type { Task } from '../lib/model'
import { useTasks } from '../lib/store'
import { CalendarIcon, DuePanel, Flag, moveTo, NO_DUE, PriorityPanel } from './bits'

/** Starts picking tasks to change together; at the top of every list. */
export function SelectButton() {
  const { selected, select } = useTasks()
  return (
    <button type="button" className={`icon-btn ${selected ? 'on' : ''}`} title="Select tasks" aria-label="Select tasks" aria-pressed={!!selected} onClick={() => select(selected ? null : [])}>
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
        <path d="M1.5 4l1.5 1.5L5.5 3M1.5 11l1.5 1.5L5.5 10M8 4.2h6.5M8 11.2h6.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  )
}

/** What can be done with the tasks that are picked. */
export function SelectBar() {
  const { data, today, selected, select, updateTasks, completeTasks, duplicateTasks, deleteTasks } = useTasks()
  const { pathname } = useLocation()
  // Another page has other tasks.
  useEffect(() => select(null), [pathname, select])
  useEffect(() => {
    if (!selected) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented && !dialogOpen()) select(null)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [selected, select])
  if (!selected) return null

  const ids = data.tasks.filter((t) => selected.has(t.id)).map((t) => t.id)
  const tasks = `${ids.length} task${ids.length === 1 ? '' : 's'}`
  const change = (patch: (t: Task) => Partial<Task>, said: string) => {
    updateTasks(ids, patch, `${tasks} ${said}`)
    select(null)
  }
  const does = (run: (ids: string[]) => void) => () => {
    run(ids)
    select(null)
  }
  const none = !ids.length
  const names = data.projects.filter((p) => !p.archived)
  return (
    <div className="select-bar" role="toolbar" aria-label="Selected tasks">
      <strong>{ids.length} selected</strong>
      {none ? (
        <span className="muted small">Press the tasks you want to change.</span>
      ) : (
        <>
          <Popover button={<><CalendarIcon /> Date</>} title="Date">
            {(close) => (
              <DuePanel
                several
                value={NO_DUE}
                close={close}
                onChange={(v) => change(() => moveTo(v), v.due_date ? `moved to ${formatDue(v.due_date, v.due_time, today).label}` : 'without a date now')}
              />
            )}
          </Popover>
          <select
            aria-label="Move to project"
            value=""
            onChange={(e) => {
              const [p, s] = e.target.value.split('|')
              const name = p ? names.find((x) => x.id === p)?.name : 'Inbox'
              // A sub-task that moves without the task it was in stands on its own.
              change((t) => ({ project_id: p || null, section_id: s || null, ...(t.parent_id && !selected.has(t.parent_id) ? { parent_id: null } : {}) }), `moved to ${name}`)
            }}
          >
            <option value="" disabled hidden>
              Move to…
            </option>
            {[null, ...names].map((p) => [
              <option key={p?.id ?? ''} value={`${p?.id ?? ''}|`}>
                {p ? `# ${p.name}` : 'Inbox'}
              </option>,
              ...data.sections
                .filter((x) => x.project_id === (p?.id ?? null))
                .map((x) => (
                  <option key={x.id} value={`${p?.id ?? ''}|${x.id}`}>
                    {p?.name ?? 'Inbox'} / {x.name}
                  </option>
                )),
            ])}
          </select>
          <Popover button={<><Flag p={4} /> Priority</>} title="Priority">
            {(close) => <PriorityPanel value={null} onChange={(priority) => change(() => ({ priority }), priority === 4 ? 'without a priority now' : `set to priority ${priority}`)} close={close} />}
          </Popover>
          <select
            aria-label="Add label"
            value=""
            onChange={(e) => {
              const l = data.labels.find((x) => x.id === e.target.value)!
              change((t) => ({ labels: [...new Set([...t.labels, l.id])] }), `labeled @${l.name}`)
            }}
            hidden={!data.labels.length}
          >
            <option value="" disabled hidden>
              Label…
            </option>
            {data.labels.map((l) => (
              <option key={l.id} value={l.id}>
                @{l.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Assign to"
            value=""
            onChange={(e) => {
              const who = data.people.find((p) => p.email === e.target.value)
              change(() => ({ assignee: who?.email ?? null }), who ? `assigned to ${who.name}` : 'unassigned')
            }}
          >
            <option value="" disabled hidden>
              Assign…
            </option>
            <option value="nobody">Nobody</option>
            {data.people.map((p) => (
              <option key={p.email} value={p.email}>
                {p.name}
              </option>
            ))}
          </select>
          <button type="button" className="chip-btn" onClick={does(completeTasks)}>
            ✓ Complete
          </button>
          <Popover button="⋯" title="More for the selected tasks" align="right">
            {() => (
              <div className="menu">
                <button type="button" onClick={does(duplicateTasks)}>
                  Duplicate
                </button>
                <button type="button" className="danger" onClick={does(deleteTasks)}>
                  Delete {tasks}
                </button>
              </div>
            )}
          </Popover>
        </>
      )}
      <button type="button" className="icon" aria-label="Stop selecting" onClick={() => select(null)}>
        ×
      </button>
    </div>
  )
}
