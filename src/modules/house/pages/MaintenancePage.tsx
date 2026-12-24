import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { describeRecurrence, formatDue, parseDue, todayLocal } from '../../tasks/lib/dates'
import { Empty, Field, ItemSelect, PlaceSelect, Sheet } from '../components/ui'
import { SEASONS, type Maintenance, type Season } from '../lib/model'
import { placePath } from '../lib/places'
import { useHouse } from '../lib/store'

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
  const [edit, setEdit] = useState<Partial<Maintenance> & { when?: string } | null>(null)
  const today = todayLocal()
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
        Each one is a repeating task in the <Link to="/tasks">Home project in Tasks</Link>, so it shows up in Today and Upcoming. Check it off there and it moves to the next date.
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
              const due = m.due_date && !m.task_completed_at ? formatDue(m.due_date, null, today) : null
              const forWhat = [data.items.find((i) => i.id === m.item_id)?.name, placePath(data.places, m.place_id)].filter(Boolean).join(' · ')
              return (
                <li key={m.id}>
                  <button type="button" className="hs-row-btn" onClick={() => setEdit({ ...m, when: m.due_string ?? '' })}>
                    <span className="hs-grow">
                      <strong>{m.name}</strong>
                      {forWhat && <span className="muted small"> · {forWhat}</span>}
                      <div className="muted small">
                        {m.due_string || 'No schedule'}
                        {m.last_done_at ? ` · last done ${m.last_done_at.slice(0, 10)}` : ' · not done yet'}
                        {m.times_done > 1 ? ` · ${m.times_done} times` : ''}
                      </div>
                    </span>
                    {due && <span className={`hs-due ${due.tone}`}>{due.label}</span>}
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
      {edit && <MaintenanceSheet m={edit} onClose={() => setEdit(null)} />}
    </div>
  )
}

function MaintenanceSheet({ m, onClose }: { m: Partial<Maintenance> & { when?: string }; onClose(): void }) {
  const { create, patch, remove } = useHouse()
  const [d, setD] = useState({ name: '', notes: '', season: null as Season | null, item_id: null as string | null, place_id: null as string | null, when: '', ...m })
  const [confirm, setConfirm] = useState(false)
  const today = todayLocal()
  const due = d.when.trim() ? parseDue(d.when, today) : null
  const whenChanged = d.when.trim() !== (m.due_string ?? '').trim()

  const save = () => {
    if (!d.name.trim() || (d.when.trim() && !due)) return
    const row = { name: d.name.trim(), notes: d.notes, season: d.season, item_id: d.item_id, place_id: d.place_id }
    const schedule = due && whenChanged ? { schedule: { due_date: due.date, due_string: due.recurrence ? describeRecurrence(due.recurrence) : due.string, recurrence: due.recurrence ?? null } } : undefined
    if (m.id) patch('maintenance', m.id, row, schedule)
    else create<Maintenance>('maintenance', { ...row, task_id: null, position: Date.now() / 1000, due_date: due?.date ?? null, due_string: d.when, task_completed_at: null, last_done_at: null, times_done: 0 }, schedule)
    onClose()
  }

  return (
    <Sheet
      title={m.id ? 'Edit maintenance' : 'New maintenance'}
      onClose={onClose}
      onSubmit={save}
      draft={d}
      footer={
        m.id &&
        (confirm ? (
          <button
            type="button"
            className="danger"
            onClick={() => {
              remove('maintenance', m.id!)
              onClose()
            }}
          >
            Delete it and its task
          </button>
        ) : (
          <button type="button" className="danger" onClick={() => setConfirm(true)}>
            Delete
          </button>
        ))
      }
    >
      <div className="hs-form">
        <Field label="What" wide>
          <input autoFocus value={d.name} placeholder="e.g. Replace HVAC filter" onChange={(e) => setD({ ...d, name: e.target.value })} required />
        </Field>
        <Field label="How often" wide>
          <input value={d.when} placeholder="e.g. every 3 months, every oct 15, every year" onChange={(e) => setD({ ...d, when: e.target.value })} />
          <span className={`small ${d.when.trim() && !due ? 'bad' : 'muted'}`}>
            {!d.when.trim()
              ? 'Leave blank for no reminder.'
              : !due
                ? "I don't understand that schedule yet. Try “every 3 months” or “every apr 1”."
                : `${due.recurrence ? describeRecurrence(due.recurrence) : 'Once'}, next on ${due.date}${!due.recurrence ? ' (not repeating)' : ''}`}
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
      {m.id && confirm && <p className="small muted">Its reminder task goes too. Past check-offs stay in Tasks history.</p>}
    </Sheet>
  )
}
