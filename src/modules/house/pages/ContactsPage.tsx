import { useState } from 'react'
import { Empty, Field, Sheet } from '../components/ui'
import type { Contact } from '../lib/model'
import { useHouse } from '../lib/store'

/** Contractors and service people, with what they did for us. */
export function ContactsPage() {
  const { data } = useHouse()
  const [edit, setEdit] = useState<Partial<Contact> | null>(null)
  return (
    <div className="hs-page">
      <div className="hs-head">
        <h1>Contractors</h1>
        <button type="button" className="primary" onClick={() => setEdit({})}>
          + Add
        </button>
      </div>
      {data.contacts.length === 0 ? (
        <Empty icon="👷" title="No contractors yet">
          <p className="muted">Plumbers, electricians, HVAC, handymen: who they are, how to reach them, and whether you'd hire them again.</p>
        </Empty>
      ) : (
        <ul className="hs-list card hs-card">
          {data.contacts.map((c) => {
            const jobs = data.jobs.filter((j) => j.contact_id === c.id)
            return (
              <li key={c.id}>
                <button type="button" className="hs-row-btn" onClick={() => setEdit(c)}>
                  <span className="hs-grow">
                    <strong>{c.name}</strong>
                    {c.trade && <span className="tag">{c.trade}</span>}
                    {c.hire_again === 1 && <span className="tag hs-yes">Would hire again</span>}
                    {c.hire_again === 0 && <span className="tag hs-no">Would not hire again</span>}
                    <div className="muted small">{[c.phone, c.email, jobs.length ? `${jobs.length} job${jobs.length > 1 ? 's' : ''}: ${jobs.map((j) => j.title).join(', ')}` : ''].filter(Boolean).join(' · ')}</div>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {edit && <ContactSheet c={edit} onClose={() => setEdit(null)} />}
    </div>
  )
}

function ContactSheet({ c, onClose }: { c: Partial<Contact>; onClose(): void }) {
  const { create, patch, remove } = useHouse()
  const [d, setD] = useState<Partial<Contact>>({ name: '', trade: '', phone: '', email: '', website: '', notes: '', hire_again: null, ...c })
  const [confirm, setConfirm] = useState(false)
  const save = () => {
    if (!d.name?.trim()) return
    const row = { name: d.name.trim(), trade: d.trade ?? '', phone: d.phone ?? '', email: d.email ?? '', website: d.website ?? '', notes: d.notes ?? '', hire_again: d.hire_again ?? null }
    if (c.id) patch('contacts', c.id, row)
    else create<Contact>('contacts', row)
    onClose()
  }
  const text = (k: 'name' | 'trade' | 'phone' | 'email' | 'website', label: string, ph = '') => (
    <Field label={label}>
      <input value={d[k] ?? ''} placeholder={ph} onChange={(e) => setD({ ...d, [k]: e.target.value })} required={k === 'name'} />
    </Field>
  )
  return (
    <Sheet
      title={c.id ? c.name! : 'New contractor'}
      onClose={onClose}
      onSubmit={save}
      draft={d}
      footer={
        c.id &&
        (confirm ? (
          <button
            type="button"
            className="danger"
            onClick={() => {
              remove('contacts', c.id!)
              onClose()
            }}
          >
            Really delete
          </button>
        ) : (
          <button type="button" className="danger" onClick={() => setConfirm(true)}>
            Delete
          </button>
        ))
      }
    >
      <div className="hs-form">
        {text('name', 'Name')}
        {text('trade', 'Trade', 'e.g. Plumber')}
        {text('phone', 'Phone')}
        {text('email', 'Email')}
        {text('website', 'Website')}
        <Field label="Hire again?">
          <select value={d.hire_again == null ? '' : String(d.hire_again)} onChange={(e) => setD({ ...d, hire_again: e.target.value === '' ? null : (Number(e.target.value) as 0 | 1) })}>
            <option value="">Not sure yet</option>
            <option value="1">Yes</option>
            <option value="0">No</option>
          </select>
        </Field>
        <Field label="Notes" wide>
          <textarea rows={3} value={d.notes} onChange={(e) => setD({ ...d, notes: e.target.value })} />
        </Field>
      </div>
    </Sheet>
  )
}
