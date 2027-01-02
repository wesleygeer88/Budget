import { useState } from 'react'
import { Link } from 'react-router-dom'
import { DateInput } from '../../../core/DateInput'
import { formatDue, todayLocal } from '../../tasks/lib/dates'
import { useTasks } from '../../tasks/lib/store'
import { Empty, Field, ItemSelect, PlaceSelect, Sheet, TxnPicker } from '../components/ui'
import { TODOS, listOf } from '../lib/lists'
import { STATUSES, type Job, type JobKind, type JobStatus } from '../lib/model'
import { money, placePath } from '../lib/places'
import { changes, useHouse, useOpen } from '../lib/store'
import { onDate, warrantyWords } from '../lib/words'

/** Repairs (what broke, who fixed it, what it cost) and projects (plans, budgets, costs). */
export function JobsPage() {
  const { data } = useHouse()
  const [tab, setTab] = useState<JobKind | 'all'>('all')
  const [edit, setEdit] = useOpen(data.jobs)
  const when = (j: Job) => j.done_on ?? j.started_on ?? j.created_at
  const list = data.jobs.filter((j) => tab === 'all' || j.kind === tab).sort((a, b) => when(b).localeCompare(when(a)))
  const spent = (id: string) => data.jobTxns.filter((t) => t.job_id === id).reduce((a, t) => a + (t.kind === 'income' ? -t.amount_cents : t.amount_cents), 0)
  const open = list.filter((j) => j.status !== 'done')
  const done = list.filter((j) => j.status === 'done')

  const row = (j: Job) => {
    const cost = spent(j.id)
    const who = data.contacts.find((c) => c.id === j.contact_id)?.name ?? j.contact_was
    const what = [data.items.find((i) => i.id === j.item_id)?.name ?? j.item_was, placePath(data.places, j.place_id)].filter(Boolean).join(' · ')
    const date = j.done_on ? onDate(j.done_on) : j.started_on ? `started ${onDate(j.started_on)}` : ''
    return (
      <li key={j.id}>
        <button type="button" className="hs-row-btn" onClick={() => setEdit(j)}>
          <span className="hs-grow">
            <strong>{j.title}</strong>
            <span className="tag">{j.kind === 'repair' ? 'Repair' : 'Project'}</span>
            {j.status !== 'done' && <span className="tag">{STATUSES.find((s) => s.id === j.status)?.label}</span>}
            <div className="muted small">{[what, who, date, j.warranty_until ? warrantyWords(j.warranty_until) : ''].filter(Boolean).join(' · ')}</div>
          </span>
          <span className="num small">
            {cost ? money(cost) : ''}
            {j.budget_cents ? <div className="muted">{`${cost ? 'of' : j.kind === 'project' ? 'budget' : 'quote'} ${money(j.budget_cents)}`}</div> : null}
          </span>
        </button>
      </li>
    )
  }

  return (
    <div className="hs-page">
      <div className="hs-head">
        <h1>Repairs and projects</h1>
        <div className="seg hs-seg3">
          {(['all', 'repair', 'project'] as const).map((k) => (
            <button key={k} type="button" className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
              {k === 'all' ? 'All' : k === 'repair' ? 'Repairs' : 'Projects'}
            </button>
          ))}
        </div>
        <button type="button" className="primary" onClick={() => setEdit({ kind: tab === 'project' ? 'project' : 'repair', status: tab === 'project' ? 'planned' : 'done' })}>
          + Add
        </button>
      </div>
      {list.length === 0 && (
        <Empty icon="🔧" title="Nothing logged yet">
          <p className="muted">Log a repair when something gets fixed, or plan a project with a budget. Link Budget transactions to see what it really cost.</p>
        </Empty>
      )}
      {tab !== 'repair' && <ToDos />}
      {open.length > 0 && (
        <section className="card hs-card">
          <div className="card-head">
            <h2>Open</h2>
          </div>
          <ul className="hs-list">{open.map(row)}</ul>
        </section>
      )}
      {done.length > 0 && (
        <section className="card hs-card">
          <div className="card-head">
            <h2>Done</h2>
          </div>
          <ul className="hs-list">{done.map(row)}</ul>
        </section>
      )}
      {edit && <JobSheet key={edit.id} job={edit} onClose={() => setEdit(null)} />}
    </div>
  )
}

/** The open tasks of Projects and To dos in Tasks. They live there; here they can be read and checked off. */
function ToDos() {
  const { data, completeTask } = useTasks()
  const list = listOf(data.projects, TODOS)
  if (!list) return null
  const today = todayLocal()
  const sections = data.sections.filter((s) => s.project_id === list.id).sort((a, b) => a.position - b.position)
  const order = (id: string | null) => sections.findIndex((s) => s.id === id)
  const todos = data.tasks
    .filter((t) => t.project_id === list.id && !t.parent_id && !t.completed_at)
    .sort((a, b) => order(a.section_id) - order(b.section_id) || a.position - b.position)
  const page = `/tasks/projects/${list.id}`
  return (
    <section className="card hs-card" aria-label={list.name}>
      <div className="card-head">
        <h2>{list.name}</h2>
        <Link className="small" to={page}>
          Open in Tasks
        </Link>
      </div>
      {todos.length === 0 && <p className="muted small">Nothing to do. Add small jobs to this list in Tasks. What has a cost, a contractor or a warranty goes here, with + Add.</p>}
      <ul className="hs-list">
        {todos.map((t) => {
          const due = t.due_date ? formatDue(t.due_date, t.due_time, today) : null
          return (
            <li key={t.id} className="hs-with-done">
              <Link className="hs-row-btn hs-todo" to={`${page}?task=${t.id}`}>
                <span className="hs-grow">
                  <strong>{t.content}</strong>
                  <div className="muted small">{sections.find((s) => s.id === t.section_id)?.name}</div>
                </span>
                {due && <span className={`hs-due ${due.tone}`}>{due.label}</span>}
              </Link>
              <button type="button" className="small" aria-label={`Done: ${t.content}`} onClick={() => completeTask(t.id)}>
                ✓ Done
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function JobSheet({ job, onClose }: { job: Partial<Job>; onClose(): void }) {
  const { data, create, patch, remove, linkTxn, unlinkTxn } = useHouse()
  const [d, setD] = useState<Partial<Job>>({ title: '', notes: '', item_id: null, place_id: null, contact_id: null, started_on: null, done_on: null, budget_cents: null, warranty_until: null, ...job })
  const [picking, setPicking] = useState(false)
  const txns = job.id ? data.jobTxns.filter((t) => t.job_id === job.id) : []
  const total = txns.reduce((a, t) => a + (t.kind === 'income' ? -t.amount_cents : t.amount_cents), 0)

  const save = () => {
    if (!d.title?.trim()) return
    const row = {
      kind: d.kind ?? 'repair',
      title: d.title.trim(),
      status: d.status ?? 'planned',
      item_id: d.item_id ?? null,
      place_id: d.place_id ?? null,
      contact_id: d.contact_id ?? null,
      started_on: d.started_on || null,
      done_on: d.done_on || (d.status === 'done' && !job.done_on ? todayLocal() : null),
      budget_cents: d.budget_cents ?? null,
      warranty_until: d.warranty_until || null,
      notes: d.notes ?? '',
    }
    if (job.id) patch('jobs', job.id, changes<Job>(job, row))
    else create<Job>('jobs', row)
    onClose()
  }
  const date = (k: 'started_on' | 'done_on' | 'warranty_until') => (
    <DateInput
      value={d[k] ?? ''}
      // A finished date means it's done.
      onChange={(day) => setD({ ...d, [k]: day || null, ...(k === 'done_on' && day ? { status: 'done' as const } : {}) })}
    />
  )

  return (
    <Sheet
      title={job.id ? job.title! : d.kind === 'project' ? 'New project' : 'New repair'}
      onClose={onClose}
      onSubmit={save}
      onDelete={job.id ? () => remove('jobs', job.id!) : undefined}
      draft={d}
    >
      <div className="hs-form">
        <Field label="What" wide>
          <input autoFocus={!job.id} value={d.title} placeholder={d.kind === 'project' ? 'e.g. Repaint the kitchen' : 'e.g. Dishwasher not draining'} onChange={(e) => setD({ ...d, title: e.target.value })} required />
        </Field>
        <Field label="Type">
          <select value={d.kind} onChange={(e) => setD({ ...d, kind: e.target.value as JobKind })}>
            <option value="repair">Repair</option>
            <option value="project">Project</option>
          </select>
        </Field>
        <Field label="Status">
          <select value={d.status} onChange={(e) => setD({ ...d, status: e.target.value as JobStatus, ...(e.target.value === 'done' ? {} : { done_on: null }) })}>
            {STATUSES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Thing">
          <ItemSelect value={d.item_id ?? null} onChange={(v) => setD({ ...d, item_id: v })} empty={job.item_was ? `${job.item_was} (deleted)` : undefined} />
        </Field>
        <Field label="Where">
          <PlaceSelect value={d.place_id ?? null} onChange={(v) => setD({ ...d, place_id: v })} empty="Anywhere" />
        </Field>
        <Field label="Who did it">
          <select value={d.contact_id ?? ''} onChange={(e) => setD({ ...d, contact_id: e.target.value || null })}>
            <option value="">{job.contact_was ? `${job.contact_was} (deleted)` : 'Us / nobody yet'}</option>
            {data.contacts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.trade ? ` (${c.trade})` : ''}
              </option>
            ))}
          </select>
        </Field>
        <Field label={d.kind === 'project' ? 'Budget' : 'Quote'}>
          <input
            type="number"
            inputMode="decimal"
            min={0}
            step="0.01"
            value={d.budget_cents == null ? '' : d.budget_cents / 100}
            onChange={(e) => setD({ ...d, budget_cents: e.target.value === '' ? null : Math.round(Number(e.target.value) * 100) })}
          />
        </Field>
        <Field label="Started">{date('started_on')}</Field>
        <Field label="Finished">{date('done_on')}</Field>
        <Field label="Warranty on the work until">{date('warranty_until')}</Field>
        <Field label="Notes" wide>
          <textarea rows={3} value={d.notes} onChange={(e) => setD({ ...d, notes: e.target.value })} />
        </Field>
      </div>
      {job.id ? (
        <div className="hs-facts">
          <div className="small">
            <strong>Costs from Budget</strong> {total ? <span>· {money(total)}</span> : null}
          </div>
          {txns.map((t) => (
            <div key={t.txn_id} className="hs-inline small">
              <span className="muted">{onDate(t.date)}</span>
              <span className="hs-grow">{t.description}</span>
              <span className="num">{money(t.amount_cents)}</span>
              <button type="button" className="icon" aria-label="Unlink" onClick={() => unlinkTxn(job.id!, t.txn_id)}>
                ✕
              </button>
            </div>
          ))}
          <button type="button" className="link small" onClick={() => setPicking(true)}>
            + Link a Budget transaction
          </button>
        </div>
      ) : (
        <p className="muted small">Save first, then link the Budget transactions that paid for it.</p>
      )}
      {picking && (
        <TxnPicker
          onClose={() => setPicking(false)}
          onPick={(t) => {
            linkTxn(job.id!, t.id)
            setPicking(false)
          }}
        />
      )}
    </Sheet>
  )
}
