import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Empty, Field, PlaceSelect, Sheet } from '../components/ui'
import { TOPICS, type Fact, type FactTopic } from '../lib/model'
import { placePath } from '../lib/places'
import { changes, useHouse, useOpen } from '../lib/store'

const HINTS: Record<FactTopic, string> = {
  filter: 'e.g. Furnace filter · 16x25x1 MERV 8',
  shutoff: 'e.g. Water main · behind the basement stairs',
  size: 'e.g. Front door lock · Kwikset SmartKey',
  other: 'e.g. Living room paint · Gray Owl, eggshell',
}

/** House facts: filters, shutoffs, sizes and anything else worth looking up later. */
export function InfoPage() {
  const { data } = useHouse()
  const [edit, setEdit] = useOpen(data.facts)
  const general = data.facts.filter((f) => !f.item_id)
  const onThings = data.facts.filter((f) => f.item_id)

  return (
    <div className="hs-page">
      <div className="hs-head">
        <h1>House info</h1>
        <button type="button" className="primary" onClick={() => setEdit({ topic: 'filter' })}>
          + Add fact
        </button>
      </div>
      {general.length === 0 && onThings.length === 0 && (
        <Empty icon="📝" title="No house facts yet">
          <p className="muted">Filter sizes, where the shutoffs and breaker panel are, paint colors, part numbers. Add them here or just tell the assistant.</p>
        </Empty>
      )}
      {TOPICS.map((t) => {
        const list = general.filter((f) => f.topic === t.id)
        if (!list.length) return null
        return (
          <section key={t.id} className="card hs-card">
            <div className="card-head">
              <h2>{t.label}</h2>
              <button type="button" className="small" onClick={() => setEdit({ topic: t.id })}>
                + Add
              </button>
            </div>
            <table>
              <tbody>
                {list.map((f) => (
                  <tr key={f.id} className="hs-click" onClick={() => setEdit(f)}>
                    <td>
                      <button type="button" className="link hs-open">
                        {f.label}
                      </button>
                    </td>
                    <td>
                      <strong>{f.value}</strong>
                      {f.notes && <div className="muted small">{f.notes}</div>}
                    </td>
                    <td className="muted small">{placePath(data.places, f.place_id)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )
      })}
      {onThings.length > 0 && (
        <section className="card hs-card">
          <div className="card-head">
            <h2>On your things</h2>
          </div>
          <table>
            <tbody>
              {onThings.map((f) => {
                const item = data.items.find((i) => i.id === f.item_id)
                return (
                  <tr key={f.id}>
                    <td>
                      <Link to={`/house/things?item=${f.item_id}`}>{item?.name}</Link>
                    </td>
                    <td>{f.label}</td>
                    <td>
                      <strong>{f.value}</strong>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </section>
      )}
      {edit && <FactSheet key={edit.id} fact={edit} onClose={() => setEdit(null)} />}
    </div>
  )
}

function FactSheet({ fact, onClose }: { fact: Partial<Fact>; onClose(): void }) {
  const { create, patch, remove } = useHouse()
  const [d, setD] = useState<Partial<Fact>>({ label: '', value: '', notes: '', place_id: null, ...fact })
  const save = () => {
    if (!d.label?.trim()) return
    const row = { topic: d.topic ?? 'other', label: d.label.trim(), value: d.value ?? '', notes: d.notes ?? '', place_id: d.place_id ?? null }
    if (fact.id) patch('facts', fact.id, changes<Fact>(fact, row))
    else create<Fact>('facts', { ...row, item_id: null, position: Date.now() / 1000 })
    onClose()
  }
  const [hintLabel, hintValue] = HINTS[d.topic ?? 'other'].replace('e.g. ', '').split(' · ')
  return (
    <Sheet title={fact.id ? 'Edit fact' : 'New fact'} onClose={onClose} onSubmit={save} onDelete={fact.id ? () => remove('facts', fact.id!) : undefined} draft={d}>
      <div className="hs-form">
        <Field label="Kind">
          <select value={d.topic} onChange={(e) => setD({ ...d, topic: e.target.value as FactTopic })}>
            {TOPICS.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Where (optional)">
          <PlaceSelect value={d.place_id ?? null} onChange={(v) => setD({ ...d, place_id: v })} empty="Whole house" />
        </Field>
        <Field label="What" wide>
          <input autoFocus={!fact.id} value={d.label} placeholder={hintLabel} onChange={(e) => setD({ ...d, label: e.target.value })} required />
        </Field>
        <Field label="Answer" wide>
          <input value={d.value} placeholder={hintValue} onChange={(e) => setD({ ...d, value: e.target.value })} />
        </Field>
        <Field label="Notes" wide>
          <textarea rows={2} value={d.notes} onChange={(e) => setD({ ...d, notes: e.target.value })} />
        </Field>
      </div>
    </Sheet>
  )
}
