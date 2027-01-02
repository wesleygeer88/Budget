import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { describeRecurrence, formatDue, parseDue, todayLocal } from '../../tasks/lib/dates'
import { useTasks } from '../../tasks/lib/store'
import { Empty, Field, ItemSelect, PlaceSelect, Sheet } from '../components/ui'
import { CHORES, OUTDOORS, listOf } from '../lib/lists'
import { SEASONS, type Maintenance, type Season } from '../lib/model'
import { placePath } from '../lib/places'
import { changes, useHouse, useOpen } from '../lib/store'
import { onDate, onDay } from '../lib/words'

const STARTERS: { name: string; when: string; season: Season | null }[] = [
  { name: 'Replace HVAC filter', when: 'every 3 months', season: null },
  { name: 'Test smoke and CO detectors', when: 'every 6 months', season: null },
  { name: 'Clean gutters', when: 'every oct 15', season: 'fall' },
  { name: 'Winterize outside faucets', when: 'every nov 1', season: 'winter' },
  { name: 'Service lawn mower', when: 'every apr 1', season: 'spring' },
  { name: 'Clean dryer vent', when: 'every year', season: null },
]

/** Recurring upkeep; each item is a repeating task in Tasks, so reminders show up there. */
export function MaintenancePage() {
  const { data } = useHouse()
  const { data: tasks, completeTask } = useTasks()
  const [edit, setEdit] = useOpen<Maintenance & { when?: string }>(data.maintenance)
  const today = todayLocal()
  const chores = listOf(tasks.projects, CHORES)
  const groups = useMemo(
    () =>
      SEASONS.map((s) => ({
        ...s,
        list: data.maintenance.filter((m) => (m.season ?? null) === s.id).sort((a, b) => (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999')),
      })).filter((g) => g.list.length),
    [data.maintenance],
  )

  return (
    <div className="hs-page">
      <div className="hs-head">
        <h1>Maintenance</h1>
        <button type="button" className="primary" onClick={() => setEdit({})}>
          + Add
        </button>
      </div>
      <p className="muted small">
        Each one with a schedule is a repeating task in Tasks, in the list for where it is: <Link to={chores ? `/tasks/projects/${chores.id}` : '/tasks'}>{chores?.name ?? CHORES.name}</Link>, or {listOf(tasks.projects, OUTDOORS)?.name ?? OUTDOORS.name} for outside. So it shows up in Today and Upcoming. Press Done here or check it off there, and it moves to the next date.
      </p>
      {groups.length === 0 && (
        <Empty icon="🧰" title="No maintenance yet">
          <p className="muted">Start with a few common ones:</p>
          <div className="hs-chips">
            {STARTERS.map((s) => (
              <button key={s.name} type="button" className="small" onClick={() => setEdit({ name: s.name, when: s.when, season: s.season })}>
                {s.name}
              </button>
            ))}
          </div>
        </Empty>
      )}
      {groups.map((g) => (
        <section key={g.label} className="card hs-card">
          <div className="card-head">
            <h2>{g.label}</h2>
          </div>
          <ul className="hs-list">
            {g.list.map((m) => {
              // Straight from Tasks, so checking it off shows at once.
              const task = tasks.tasks.find((t) => t.id === m.task_id)
              const due = task?.due_date && !task.completed_at ? formatDue(task.due_date, task.due_time, today) : null
              const forWhat = [data.items.find((i) => i.id === m.item_id)?.name, placePath(data.places, m.place_id)].filter(Boolean).join(' · ')
              return (
                <li key={m.id} className="hs-with-done">
                  <button type="button" className="hs-row-btn" onClick={() => setEdit(m)}>
                    <span className="hs-grow">
                      <strong>{m.name}</strong>
                      {forWhat && <span className="muted small"> · {forWhat}</span>}
                      <div className="muted small">
                        {m.due_string || 'No schedule'}
                        {m.last_done_at ? ` · last done ${onDay(m.last_done_at)}` : ' · not done yet'}
                        {m.times_done > 1 ? ` · ${m.times_done} times` : ''}
                      </div>
                    </span>
                    {due && <span className={`hs-due ${due.tone}`}>{due.label}</span>}
                  </button>
                  {task && !task.completed_at && (
                    <button type="button" className="small" aria-label={`Done: ${m.name}`} onClick={() => completeTask(task.id)}>
                      ✓ Done
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      ))}
      {edit && <MaintenanceSheet key={edit.id} m={edit} onClose={() => setEdit(null)} />}
    </div>
  )
}

function MaintenanceSheet({ m, onClose }: { m: Partial<Maintenance> & { when?: string }; onClose(): void }) {
  const { create, patch, remove } = useHouse()
  const [d, setD] = useState({ name: '', notes: '', season: null as Season | null, item_id: null as string | null, place_id: null as string | null, when: m.due_string ?? '', ...m })
  const today = todayLocal()
  const due = d.when.trim() ? parseDue(d.when, today) : null
  const whenChanged = d.when.trim() !== (m.due_string ?? '').trim()

  const save = () => {
    if (!d.name.trim() || (d.when.trim() && !due)) return
    const row = { name: d.name.trim(), notes: d.notes, season: d.season, item_id: d.item_id, place_id: d.place_id }
    const schedule = !whenChanged
      ? undefined
      : { schedule: due ? { due_date: due.date, due_string: due.recurrence ? describeRecurrence(due.recurrence) : due.string, recurrence: due.recurrence ?? null } : null }
    if (m.id) patch('maintenance', m.id, changes<Maintenance>(m, row), schedule)
    else create<Maintenance>('maintenance', { ...row, task_id: null, position: Date.now() / 1000, due_date: due?.date ?? null, due_string: d.when, task_completed_at: null, last_done_at: null, times_done: 0 }, schedule)
    onClose()
  }

  return (
    <Sheet
      title={m.id ? 'Edit maintenance' : 'New maintenance'}
      onClose={onClose}
      onSubmit={save}
      onDelete={m.id ? () => remove('maintenance', m.id!) : undefined}
      draft={d}
    >
      <div className="hs-form">
        <Field label="What" wide>
          <input autoFocus={!m.id} value={d.name} placeholder="e.g. Replace HVAC filter" onChange={(e) => setD({ ...d, name: e.target.value })} required />
        </Field>
        <Field label="How often" wide>
          <input value={d.when} placeholder="e.g. every 3 months, every oct 15, every year" onChange={(e) => setD({ ...d, when: e.target.value })} />
          <span className={`small ${d.when.trim() && !due ? 'bad' : 'muted'}`}>
            {!d.when.trim()
              ? m.task_id
                ? 'No schedule: its reminder goes from Tasks.'
                : 'Leave blank for no reminder.'
              : !due
                ? "I don't understand that schedule yet. Try “every 3 months” or “every apr 1”."
                : due.recurrence ? `Repeats ${describeRecurrence(due.recurrence)}, next ${onDate(due.date, today)}` : `Once, ${onDate(due.date, today)}. Start with “every” to repeat it.`}
          </span>
        </Field>
        <Field label="Season list">
          <select value={d.season ?? ''} onChange={(e) => setD({ ...d, season: (e.target.value || null) as Season | null })}>
            {SEASONS.map((s) => (
              <option key={s.label} value={s.id ?? ''}>
                {s.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="For which thing">
          <ItemSelect value={d.item_id} onChange={(v) => setD({ ...d, item_id: v })} />
        </Field>
        <Field label="Where">
          <PlaceSelect value={d.place_id} onChange={(v) => setD({ ...d, place_id: v })} empty="Anywhere" />
        </Field>
        <Field label="Notes" wide>
          <textarea rows={2} value={d.notes} placeholder="e.g. 16x25x1 MERV 8, the box is in the garage" onChange={(e) => setD({ ...d, notes: e.target.value })} />
        </Field>
      </div>
    </Sheet>
  )
}
