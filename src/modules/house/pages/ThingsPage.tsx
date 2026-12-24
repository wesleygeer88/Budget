import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Empty, Field, ItemSelect, PlaceSelect, Sheet, TxnPicker } from '../components/ui'
import type { Category, Fact, Item, Place, PlaceKind } from '../lib/model'
import { itemsIn, matches, money, placeAndInside, placePath, placeTree, whereIs } from '../lib/places'
import { newId, useHouse } from '../lib/store'

/** Everything you own, by place. */
export function ThingsPage() {
  const { data, create } = useHouse()
  const [params, setParams] = useSearchParams()
  const placeId = params.get('place')
  const itemId = params.get('item')
  const [q, setQ] = useState('')
  const [quick, setQuick] = useState('')
  const [editPlace, setEditPlace] = useState<Partial<Place> | null>(null)

  const set = (k: string, v: string | null) => {
    const next = new URLSearchParams(params)
    if (v) next.set(k, v)
    else next.delete(k)
    setParams(next, { replace: k === 'item' })
  }

  const place = data.places.find((p) => p.id === placeId) ?? null
  const counts = useMemo(() => {
    const m = new Map<string, number>()
    for (const p of data.places) m.set(p.id, itemsIn(data.places, data.items, p.id).length)
    return m
  }, [data.places, data.items])

  const list = useMemo(() => {
    let items = place ? itemsIn(data.places, data.items, place.id) : data.items
    if (q.trim()) {
      items = items.filter((i) => {
        const facts = data.facts.filter((f) => f.item_id === i.id)
        const cat = data.categories.find((c) => c.id === i.category_id)?.name ?? ''
        return matches(`${i.name} ${i.notes} ${cat} ${whereIs(data.places, data.items, i)} ${facts.map((f) => `${f.label} ${f.value}`).join(' ')}`, q)
      })
    }
    return items
  }, [place, data, q])

  const addQuick = () => {
    const name = quick.trim()
    if (!name) return
    create<Item>('items', {
      name,
      place_id: place?.id ?? null,
      in_item_id: null,
      category_id: null,
      quantity: 1,
      notes: '',
      budget_txn_id: null,
      created_by: data.me,
      created_at: '',
      updated_by: data.me,
      updated_at: '',
    })
    setQuick('')
  }

  const tree = placeTree(data.places)
  const item = data.items.find((i) => i.id === itemId)

  return (
    <div className="hs-page wide">
      <div className="hs-head">
        <h1>{place ? placePath(data.places, place.id) : 'All things'}</h1>
        <input className="hs-search" type="search" placeholder="Search things" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="hs-split">
        <aside className="hs-tree">
          <button type="button" className={`hs-tree-row${!place ? ' on' : ''}`} onClick={() => set('place', null)}>
            <span className="hs-grow">Everything</span>
            <span className="muted small">{data.items.length}</span>
          </button>
          {tree.map(({ place: p, depth }) => (
            <div key={p.id} className={`hs-tree-row${p.id === placeId ? ' on' : ''}`} style={{ paddingLeft: 8 + depth * 16 }}>
              <button type="button" className="hs-tree-name" onClick={() => set('place', p.id)}>
                {p.kind === 'outside' ? '🌳 ' : depth === 0 ? '🚪 ' : ''}
                {p.name}
              </button>
              <span className="muted small">{counts.get(p.id) || ''}</span>
              <button type="button" className="icon small" title={`Edit ${p.name}`} aria-label={`Edit ${p.name}`} onClick={() => setEditPlace(p)}>
                ⋯
              </button>
            </div>
          ))}
          <div className="hs-tree-add">
            <button type="button" className="small" onClick={() => setEditPlace({ kind: 'room', parent_id: null })}>
              + Room
            </button>
            <button type="button" className="small" onClick={() => setEditPlace({ kind: 'outside', parent_id: null })}>
              + Outside
            </button>
            {place && (
              <button type="button" className="small" onClick={() => setEditPlace({ kind: 'spot', parent_id: place.id })}>
                + Spot in {place.name}
              </button>
            )}
          </div>
        </aside>

        <section className="hs-main">
          <form
            className="hs-quick"
            onSubmit={(e) => {
              e.preventDefault()
              addQuick()
            }}
          >
            <input placeholder={place ? `Add a thing to ${place.name}…` : 'Add a thing…'} value={quick} onChange={(e) => setQuick(e.target.value)} />
            <button type="submit" className="primary" disabled={!quick.trim()}>
              Add
            </button>
          </form>
          {list.length === 0 ? (
            data.items.length === 0 ? (
              <Empty icon="📦" title="Nothing here yet">
                <p className="muted">Add rooms on the left, then add things here, or just tell the assistant on the Ask page where you put something.</p>
              </Empty>
            ) : (
              <p className="muted">Nothing matches.</p>
            )
          ) : (
            <ul className="hs-list">
              {list.map((i) => (
                <ItemRow key={i.id} item={i} showWhere onOpen={() => set('item', i.id)} />
              ))}
            </ul>
          )}
        </section>
      </div>
      {item && <ItemSheet item={item} onClose={() => set('item', null)} />}
      {editPlace && <PlaceSheet place={editPlace} onClose={() => setEditPlace(null)} />}
    </div>
  )
}

function ItemRow({ item, showWhere, onOpen }: { item: Item; showWhere?: boolean; onOpen(): void }) {
  const { data } = useHouse()
  const cat = data.categories.find((c) => c.id === item.category_id)?.name
  const facts = data.facts.filter((f) => f.item_id === item.id)
  const inside = data.items.filter((i) => i.in_item_id === item.id).length
  return (
    <li>
      <button type="button" className="hs-row-btn" onClick={onOpen}>
        <span className="hs-grow">
          <strong>{item.name}</strong>
          {item.quantity !== 1 && <span className="muted"> ×{item.quantity}</span>}
          {inside > 0 && <span className="tag">{inside} inside</span>}
          {cat && <span className="tag">{cat}</span>}
          {showWhere && <div className="muted small">{whereIs(data.places, data.items, item) || 'Place unknown'}</div>}
          {facts.length > 0 && <div className="small hs-facts-inline">{facts.map((f) => `${f.label}: ${f.value}`).join(' · ')}</div>}
        </span>
      </button>
    </li>
  )
}

function ItemSheet({ item, onClose }: { item: Item; onClose(): void }) {
  const { data, patch, remove, create, nameOf } = useHouse()
  const [draft, setDraft] = useState(item)
  const [newCat, setNewCat] = useState('')
  const [picking, setPicking] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const facts = data.facts.filter((f) => f.item_id === item.id)
  const txn = data.itemTxns.find((t) => t.id === draft.budget_txn_id)
  const inside = data.items.filter((i) => i.in_item_id === item.id)

  const save = () => {
    let category_id = draft.category_id
    if (category_id === '__new' && newCat.trim()) {
      const existing = data.categories.find((c) => c.name.toLowerCase() === newCat.trim().toLowerCase())
      category_id = existing?.id ?? create<Category>('categories', { name: newCat.trim(), position: data.categories.length + 1 })
    } else if (category_id === '__new') category_id = null
    const changed: Record<string, unknown> = {}
    for (const k of ['name', 'place_id', 'in_item_id', 'quantity', 'notes', 'budget_txn_id'] as const) if (draft[k] !== item[k]) changed[k] = draft[k]
    if (category_id !== item.category_id) changed.category_id = category_id
    if (Object.keys(changed).length) patch('items', item.id, changed)
    onClose()
  }

  return (
    <Sheet
      title={item.name}
      onClose={onClose}
      onSubmit={save}
      draft={[draft, newCat]}
      footer={
        confirm ? (
          <button
            type="button"
            className="danger"
            onClick={() => {
              remove('items', item.id)
              onClose()
            }}
          >
            Really delete
          </button>
        ) : (
          <button type="button" className="danger" onClick={() => setConfirm(true)}>
            Delete
          </button>
        )
      }
    >
      <div className="hs-form">
        <Field label="Name" wide>
          <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} required />
        </Field>
        <Field label="Place">
          <PlaceSelect value={draft.place_id} onChange={(v) => setDraft({ ...draft, place_id: v })} empty="Place unknown" />
        </Field>
        <Field label="Inside (bin or box)">
          <ItemSelect value={draft.in_item_id} onChange={(v) => setDraft({ ...draft, in_item_id: v })} filter={(id) => id !== item.id} />
        </Field>
        <Field label="Category">
          <select value={draft.category_id ?? ''} onChange={(e) => setDraft({ ...draft, category_id: e.target.value || null })}>
            <option value="">None</option>
            {data.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
            <option value="__new">New category…</option>
          </select>
          {draft.category_id === '__new' && <input placeholder="Category name" value={newCat} onChange={(e) => setNewCat(e.target.value)} autoFocus />}
        </Field>
        <Field label="How many">
          <input type="number" min={0} value={draft.quantity} onChange={(e) => setDraft({ ...draft, quantity: Math.max(0, Number(e.target.value) || 0) })} />
        </Field>
        <Field label="Notes" wide>
          <textarea rows={2} value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} />
        </Field>
      </div>

      <FactsEditor facts={facts} newFact={{ item_id: item.id, place_id: null, topic: 'size' }} />

      {inside.length > 0 && (
        <div className="small">
          <strong>Inside:</strong> {inside.map((i) => i.name).join(', ')}
        </div>
      )}

      <div className="hs-inline small">
        <strong>Purchase:</strong>
        {draft.budget_txn_id ? (
          <>
            <span>{txn ? `${txn.date} · ${txn.description} · ${money(txn.amount_cents)}` : 'Linked Budget purchase'}</span>
            <button type="button" className="link" onClick={() => setDraft({ ...draft, budget_txn_id: null })}>
              Unlink
            </button>
          </>
        ) : (
          <button type="button" className="link" onClick={() => setPicking(true)}>
            Link a Budget purchase
          </button>
        )}
      </div>
      <p className="muted small">
        Added {item.created_by ? `by ${nameOf(item.created_by)} ` : ''}
        {item.created_at ? `on ${item.created_at.slice(0, 10)}` : ''}
      </p>
      {picking && (
        <TxnPicker
          onClose={() => setPicking(false)}
          onPick={(t) => {
            setDraft({ ...draft, budget_txn_id: t.id })
            setPicking(false)
          }}
        />
      )}
    </Sheet>
  )
}

/** Edit facts in place: label, value, delete; plus a row to add one. */
export function FactsEditor({ facts, newFact }: { facts: Fact[]; newFact: Pick<Fact, 'item_id' | 'place_id' | 'topic'> }) {
  const { patch, remove, create } = useHouse()
  const [label, setLabel] = useState('')
  const [value, setValue] = useState('')
  const add = () => {
    if (!label.trim()) return
    create<Fact>('facts', { ...newFact, label: label.trim(), value: value.trim(), notes: '', position: Date.now() / 1000 })
    setLabel('')
    setValue('')
  }
  return (
    <div className="hs-facts">
      <div className="small">
        <strong>Facts</strong> <span className="muted">sizes, part numbers, settings</span>
      </div>
      {facts.map((f) => (
        <div key={f.id} className="hs-fact-row">
          <input defaultValue={f.label} aria-label="Fact" onBlur={(e) => e.target.value.trim() && e.target.value !== f.label && patch('facts', f.id, { label: e.target.value.trim() })} />
          <input defaultValue={f.value} aria-label="Value" onBlur={(e) => e.target.value !== f.value && patch('facts', f.id, { value: e.target.value })} />
          <button type="button" className="icon" aria-label={`Delete ${f.label}`} onClick={() => remove('facts', f.id)}>
            ✕
          </button>
        </div>
      ))}
      <div className="hs-fact-row">
        <input
          placeholder="e.g. Socket size"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), add())}
        />
        <input placeholder="e.g. 10 mm" value={value} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), add())} />
        <button type="button" className="small" onClick={add} disabled={!label.trim()}>
          Add
        </button>
      </div>
    </div>
  )
}

function PlaceSheet({ place, onClose }: { place: Partial<Place>; onClose(): void }) {
  const { data, create, patch, remove } = useHouse()
  const [draft, setDraft] = useState<Partial<Place>>({ name: '', notes: '', ...place })
  const [confirm, setConfirm] = useState(false)
  const existing = place.id ? data.places.find((p) => p.id === place.id) : undefined
  const exclude = existing ? placeAndInside(data.places, existing.id) : undefined
  const facts = existing ? data.facts.filter((f) => f.place_id === existing.id && !f.item_id) : []

  const save = () => {
    const name = draft.name?.trim()
    if (!name) return
    const kind: PlaceKind = draft.parent_id ? 'spot' : draft.kind === 'outside' ? 'outside' : 'room'
    if (existing) patch('places', existing.id, { name, parent_id: draft.parent_id ?? null, kind, notes: draft.notes ?? '' })
    else create<Place>('places', { id: newId(), name, parent_id: draft.parent_id ?? null, kind, notes: draft.notes ?? '', position: Date.now() / 1000 })
    onClose()
  }
  return (
    <Sheet
      title={existing ? `Edit ${existing.name}` : draft.parent_id ? 'New spot' : draft.kind === 'outside' ? 'New outside area' : 'New room'}
      onClose={onClose}
      onSubmit={save}
      draft={draft}
      footer={
        existing &&
        (confirm ? (
          <button
            type="button"
            className="danger"
            onClick={() => {
              remove('places', existing.id)
              onClose()
            }}
          >
            Really delete
          </button>
        ) : (
          <button type="button" className="danger" onClick={() => setConfirm(true)} title="Things and spots inside move up a level">
            Delete
          </button>
        ))
      }
    >
      <div className="hs-form">
        <Field label="Name" wide>
          <input autoFocus value={draft.name ?? ''} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder={draft.parent_id ? 'e.g. Top shelf' : 'e.g. Garage'} required />
        </Field>
        <Field label="Inside">
          <PlaceSelect value={draft.parent_id ?? null} onChange={(v) => setDraft({ ...draft, parent_id: v })} exclude={exclude} empty="Nothing (top level)" />
        </Field>
        {!draft.parent_id && (
          <Field label="Type">
            <select value={draft.kind === 'outside' ? 'outside' : 'room'} onChange={(e) => setDraft({ ...draft, kind: e.target.value as PlaceKind })}>
              <option value="room">Room / indoor area</option>
              <option value="outside">Outside (yard, shed…)</option>
            </select>
          </Field>
        )}
        <Field label="Notes" wide>
          <textarea rows={2} value={draft.notes ?? ''} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} />
        </Field>
      </div>
      {existing && <FactsEditor facts={facts} newFact={{ item_id: null, place_id: existing.id, topic: 'other' }} />}
      {confirm && <p className="small muted">Things and spots inside {existing?.name} will move up a level; nothing else is deleted.</p>}
    </Sheet>
  )
}
