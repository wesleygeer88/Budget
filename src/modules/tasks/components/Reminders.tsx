import { useState } from 'react'
import { DateInput } from '../../../core/DateInput'
import { Popover } from '../../../core/Popover'
import { NotifyPrompt } from '../../../core/reminders'
import { todayLocal } from '../lib/dates'
import type { Task } from '../lib/model'
import { goesOff, parseReminder, reminderWords, stillOn, type When } from '../lib/reminders'
import { useTasks } from '../lib/store'
import { BellIcon } from './bits'

type For = Pick<Task, 'due_date' | 'due_time' | 'assignee'>
const PRESETS = [0, 10, 30, 60, 1440]
const same = (a: When, b: When) => a.minutes === b.minutes && a.at === b.at

/** The button with a task's reminders on it, and the panel to change them. Also used while adding a task. */
export function ReminderButton({ task, value, onAdd, onRemove, className, align, empty }: { task: For; value: When[]; onAdd(w: When): void; onRemove(w: When): void; className: string; align?: 'right'; empty: string }) {
  const { today } = useTasks()
  const auto = useUsual(task)
  const all = [...(auto ? [auto] : []), ...value.filter((r) => stillOn(r, today))]
  return (
    <Popover
      className={`${className} ${value.length ? 'set' : ''}`}
      align={align}
      button={
        <>
          <BellIcon /> {all.length ? reminderWords(value.at(-1) ?? all[0], today) + (all.length > 1 ? ` + ${all.length - 1}` : '') : <span className="muted">{empty}</span>}
        </>
      }
    >
      {(close) => <ReminderPanel task={task} value={value} onAdd={onAdd} onRemove={onRemove} close={close} />}
    </Popover>
  )
}

/** The reminder every task with a time gets, when this one does. */
function useUsual(task: For): When | null {
  const { data } = useTasks()
  const { remind_before } = data.settings
  return task.due_date && task.due_time && remind_before !== null && (!task.assignee || task.assignee === data.me) ? { minutes: remind_before, at: null } : null
}

function ReminderPanel({ task, value, onAdd, onRemove, close }: { task: For; value: When[]; onAdd(w: When): void; onRemove(w: When): void; close(): void }) {
  const { today, edit } = useTasks()
  const [text, setText] = useState('')
  const [day, setDay] = useState(task.due_date && task.due_date > today ? task.due_date : today)
  const [time, setTime] = useState('')
  const usual = useUsual(task)
  const timed = !!(task.due_date && task.due_time)
  const typed = text.trim() ? parseReminder(text, task.due_date) : null
  const past = (w: When) => {
    const at = goesOff(w, task)
    return !!at && new Date(at) <= new Date()
  }
  const has = (w: When) => [usual, ...value].some((x) => x && same(x, w))
  const problem = (w: When) => (w.at === null && !timed ? 'Give the task a time first' : has(w) ? 'You have that one already' : past(w) ? "That's already past" : '')
  const add = (w: When) => {
    if (problem(w)) return
    onAdd(w)
    close()
  }
  const own: When | null = day && time ? { minutes: null, at: `${day}T${time}` } : null
  const presets = PRESETS.map((minutes) => ({ minutes, at: null })).filter((w) => !problem(w))
  return (
    <div className="due-panel">
      <input
        autoFocus
        aria-label="Type a reminder"
        placeholder="Type it, e.g. 30 min before, sat 9am"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return
          e.preventDefault()
          if (typed) add(typed)
        }}
      />
      {text.trim() && <div className={`due-preview ${typed && !problem(typed) ? '' : 'none'}`}>{typed ? problem(typed) || reminderWords(typed, today) : "Didn't catch when"}</div>}
      {(usual || value.length > 0) && (
        <ul className="reminder-list">
          {usual && (
            <li>
              <BellIcon /> <span>{reminderWords(usual, today)}</span>
              <button type="button" className="link small" title="For every task with a time" onClick={() => edit({ kind: 'settings' })}>
                Change for all
              </button>
            </li>
          )}
          {value.map((w) => (
            <li key={`${w.minutes} ${w.at}`} className={stillOn(w, today) ? '' : 'muted'}>
              <BellIcon /> <span>{reminderWords(w, today)}</span>
              <button type="button" className="icon" aria-label={`Remove the reminder ${reminderWords(w, today)}`} onClick={() => onRemove(w)}>
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      {presets.length > 0 && (
        <div className="due-shortcuts">
          {presets.map((w) => (
            <button type="button" key={w.minutes} onClick={() => add(w)}>
              {reminderWords(w, today)}
            </button>
          ))}
        </div>
      )}
      {!timed && <p className="hint">Give the task a time to be reminded so long before it, or pick a moment:</p>}
      <div className="due-manual">
        <DateInput aria-label="Day of the reminder" value={day} min={todayLocal()} onChange={setDay} />
        <input type="time" aria-label="Time of the reminder" value={time} onChange={(e) => setTime(e.target.value)} />
      </div>
      {own && (
        <button type="button" className="small" disabled={!!problem(own)} onClick={() => add(own)}>
          {problem(own) || `Remind me ${reminderWords(own, today)}`}
        </button>
      )}
      <NotifyPrompt>See reminders when you're in another window too.</NotifyPrompt>
    </div>
  )
}

/** The reminders of an open task. */
export function TaskReminders({ task }: { task: Task }) {
  const { data, addReminder, deleteReminder } = useTasks()
  const mine = data.reminders.filter((r) => r.task_id === task.id)
  return (
    <ReminderButton
      className="field-btn"
      align="right"
      empty="No reminder"
      task={task}
      value={mine}
      onAdd={(w) => addReminder(task.id, w)}
      onRemove={(w) => mine.filter((r) => same(r, w)).forEach((r) => deleteReminder(r.id))}
    />
  )
}
