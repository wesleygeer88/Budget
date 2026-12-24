import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Empty, Field, Reach, Sheet } from '../components/ui'
import { SERVICES, type Provider, type Service } from '../lib/model'
import { money } from '../lib/places'
import { changes, useHouse, useOpen } from '../lib/store'
import { monthWords } from '../lib/words'

/** Utility and service companies, with what their bills came to in the Budget. */
export function ProvidersPage() {
  const { data } = useHouse()
  const [edit, setEdit] = useOpen(data.providers)
  const months = [...new Set(data.providerSpend.map((s) => s.month))].sort()
  const lastMonths = months.slice(-12)

  return (
    <div className="hs-page">
      <div className="hs-head">
        <h1>Utilities and providers</h1>
        <button type="button" className="primary" onClick={() => setEdit({ service: 'power' })}>
          + Add
        </button>
      </div>
      <p className="muted small">Pick the Budget category each one's bills are logged under, and what they cost shows here. The average is per month with a bill, over the last 12 months.</p>
      {data.providers.length === 0 && (
        <Empty icon="🔌" title="No providers yet">
          <p className="muted">Power, gas, water, trash, internet, phone, insurance: who they are, your account number, and what they cost.</p>
        </Empty>
      )}
      {data.providers.length > 0 && (
        <div className="card hs-card scroll-x">
          <table className="hs-bills">
            <thead>
              <tr>
                <th>Provider</th>
                <th>Account</th>
                <th className="num">Latest</th>
                <th className="num">Average</th>
                <th className="num">12 months</th>
              </tr>
            </thead>
            <tbody>
              {data.providers.map((p) => {
                const svc = SERVICES.find((s) => s.id === p.service)
                const cat = data.budgetCategories.find((c) => c.id === p.budget_category_id)
                const rows = data.providerSpend.filter((s) => s.category_id === p.budget_category_id && lastMonths.includes(s.month))
                const total = rows.reduce((a, r) => a + r.cents, 0)
                const last = rows.length ? rows[rows.length - 1] : null
                return (
                  <tr key={p.id} role="row" className="hs-click" onClick={() => setEdit(p)}>
                    <td>
                      {svc?.icon}{' '}
                      <button type="button" className="link hs-open">
                        <strong>{p.name}</strong>
                      </button>
                      <div className="muted small">
                        {svc?.label}
                        {cat ? ` · Budget: ${cat.name}` : ' · not linked to Budget'}
                      </div>
                    </td>
                    <td className="small" onClick={(e) => e.target instanceof HTMLAnchorElement && e.stopPropagation()}>
                      {p.account_number}
                      <Reach phone={p.phone} website={p.website} />
                    </td>
                    <td className="num" data-label="Latest">{last ? `${money(last.cents)}` : '—'}{last && <div className="muted small">{monthWords(last.month)}</div>}</td>
                    <td className="num" data-label="Average">{rows.length ? money(Math.round(total / rows.length)) : '—'}</td>
                    <td className="num" data-label="12 months">{rows.length ? money(total) : '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {edit && <ProviderSheet key={edit.id} p={edit} onClose={() => setEdit(null)} />}
    </div>
  )
}

function ProviderSheet({ p, onClose }: { p: Partial<Provider>; onClose(): void }) {
  const { data, create, patch, remove } = useHouse()
  const [d, setD] = useState<Partial<Provider>>({ name: '', account_number: '', phone: '', website: '', notes: '', budget_category_id: null, ...p })
  const save = () => {
    if (!d.name?.trim()) return
    const row = { name: d.name.trim(), service: d.service ?? 'other', account_number: d.account_number ?? '', phone: d.phone ?? '', website: d.website ?? '', budget_category_id: d.budget_category_id ?? null, notes: d.notes ?? '' }
    if (p.id) patch('providers', p.id, changes<Provider>(p, row))
    else create<Provider>('providers', row)
    onClose()
  }
  const cats = data.budgetCategories.filter((c) => !c.archived || c.id === d.budget_category_id)
  return (
    <Sheet
      title={p.id ? p.name! : 'New provider'}
      onClose={onClose}
      onSubmit={save}
      onDelete={p.id ? () => remove('providers', p.id!) : undefined}
      draft={d}
    >
      <div className="hs-form">
        <Field label="Company">
          <input autoFocus={!p.id} value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} required />
        </Field>
        <Field label="Service">
          <select value={d.service} onChange={(e) => setD({ ...d, service: e.target.value as Service })}>
            {SERVICES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.icon} {s.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Account number">
          <input value={d.account_number} onChange={(e) => setD({ ...d, account_number: e.target.value })} />
        </Field>
        <Field label="Phone">
          <input type="tel" value={d.phone} onChange={(e) => setD({ ...d, phone: e.target.value })} />
        </Field>
        <Field label="Website">
          <input inputMode="url" value={d.website} onChange={(e) => setD({ ...d, website: e.target.value })} />
        </Field>
        <Field label="Budget category for its bills">
          <select value={d.budget_category_id ?? ''} onChange={(e) => setD({ ...d, budget_category_id: e.target.value || null })}>
            <option value="">Not linked</option>
            {cats.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Notes" wide>
          <textarea rows={2} value={d.notes} onChange={(e) => setD({ ...d, notes: e.target.value })} />
        </Field>
      </div>
      {!cats.length && (
        <p className="muted small">
          No Budget categories yet. Set them up in <Link to="/budget">Budget</Link>.
        </p>
      )}
    </Sheet>
  )
}
