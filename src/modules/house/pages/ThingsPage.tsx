import { useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useToast } from '../../../core/feedback'
import { mentions, plain } from '../../../core/find'
import { useAsked } from '../../../core/useAsked'
import { Empty, Field, ItemSelect, PlaceSelect, Sheet, TxnPicker } from '../components/ui'
import { STATUSES, type Category, type Fact, type Item, type Place, type PlaceKind, type Txn } from '../lib/model'
import { itemAndInside, itemsIn, money, placeAndInside, placePath, placeTree, whereIs } from '../lib/places'
import { changes, newId, useHouse } from '../lib/store'
import { onDate, onDay } from '../lib/words'

const NEW_THING = { place_id: null, in_item_id: null, category_id: null, quantity: 1, notes: '', budget_txn_id: null }

/** Everything you own, by place. */
export function ThingsPage() {
  const { data, create } = useHouse()
  const [params, setParams] = useSearchParams()
  const placeId = params.get('place')
  const itemId = params.get('item')
  const [q, setQ] = useState('')
  const [quick, setQuick] = useState('')
  const newThing = useRef<HTMLInputElement>(null)
  useAsked('add', () => newThing.current?.focus())
  const [editPlace, setEditPlace] = useState<Partial<Place> | null>(null)
  const [categories, setCategories] = useState(false)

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

  const found = useMemo(() => {
    if (!q.trim()) return data.items
    const fits = mentions(q)
    return data.items.filter((i) => {
      const facts = data.facts.filter((f) => f.item_id === i.id)
      const cat = data.categories.find((c) => c.id === i.category_id)?.name ?? ''
      return fits(`${i.name} ${i.notes} ${cat} ${whereIs(data.places, data.items, i)} ${facts.map((f) => `${f.label} ${f.value}`).join(' ')}`)
    })
  }, [data, q])
  const list = useMemo(() => {
    const here = place && new Set(itemsIn(data.places, data.items, place.id))
    return found.filter((i) => !here || here.has(i)).sort((a, b) => a.name.localeCompare(b.name))
  }, [data.items, data.places, found, place])

  const addQuick = () => {
    const name = quick.trim()
    if (!name) return
    create<Item>('items', { ...NEW_THING, name, place_id: place?.id ?? null })
    setQuick('')
  }

  const tree = placeTree(data.places)
  const item = data.items.find((i) => i.id === itemId)
  const placeFacts = place ? data.facts.filter((f) => f.place_id === place.id && !f.item_id) : []

  return (
    <div className="hs-page wide">
      <div className="hs-head">
        <h1>{place ? placePath(data.places, place.id) : 'All things'}</h1>
        <button type="button" className="small" onClick={() => setCategories(true)}>
          Categories
        </button>
        <input className="hs-search" type="search" placeholder="Search things" aria-label="Search things" value={q} onChange={(e) => setQ(e.target.value)} />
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
          {place && (place.notes || placeFacts.length > 0) && (
            <div className="hs-about small">
              {placeFacts.map((f) => (
                <div key={f.id}>
                  {f.label}: <strong>{f.value}</strong>
                </div>
              ))}
              {place.notes && <div className="muted">{place.notes}</div>}
            </div>
          )}
          <form
            className="hs-quick"
            onSubmit={(e) => {
              e.preventDefault()
              addQuick()
            }}
          >
            <input ref={newThing} placeholder={place ? `Add a thing to ${place.name}…` : 'Add a thing…'} value={quick} onChange={(e) => setQuick(e.target.value)} />
            <button type="submit" className="primary" disabled={!quick.trim()}>
              Add
            </button>
          </form>
          {data.items.length === 0 ? (
            <Empty icon="📦" title="Nothing here yet">
              <p className="muted">Add your rooms with + Room, then the things in them. Or just tell the assistant on the Ask page where you put something.</p>
            </Empty>
          ) : list.length === 0 ? (
            q.trim() ? (
              <p className="muted">
                Nothing{place ? ` in ${place.name}` : ''} matches “{q.trim()}”.{' '}
                {place && found.length > 0 && (
                  <button type="button" className="link" onClick={() => set('place', null)}>
                    Show the {found.length === 1 ? 'one' : found.length} elsewhere
                  </button>
                )}
              </p>
            ) : (
              <p className="muted">Nothing in {place?.name} yet.</p>
            )
          ) : (
            <ul className="hs-list">
              {list.map((i) => (
                <ItemRow key={i.id} item={i} onOpen={() => set('item', i.id)} />
              ))}
            </ul>
          )}
        </section>
      </div>
      {item && <ItemSheet key={item.id} item={item} onOpen={(id) => set('item', id)} onClose={() => set('item', null)} />}
      {editPlace && <PlaceSheet place={editPlace} onClose={() => setEditPlace(null)} onDeleted={() => editPlace.id === placeId && set('place', null)} />}
      {categories && <CategoriesSheet onClose={() => setCategories(false)} />}
    </div>
  )
}

function ItemRow({ item, onOpen }: { item: Item; onOpen(): void }) {
  const { data } = useHouse()
  const cat = data.categories.find((c) => c.id === item.category_id)?.name
  const facts = data.facts.filter((f) => f.item_id === item.id)
  const inside = data.items.filter((i) => i.in_item_id === item.id).length
  return (
    <li>
      <button type="button" className="hs-row-btn" onClick={onOpen}>
        <span className="hs-grow">
          <strong>{item.name}</strong>
          {item.quantity > 1 && <span className="muted"> ×{item.quantity}</span>}
          {item.quantity === 0 && <span className="tag hs-no">None left</span>}
          {inside > 0 && <span className="tag">{inside} inside</span>}
          {cat && <span className="tag">{cat}</span>}
          <div className="muted small">{whereIs(data.places, data.items, item) || 'Place unknown'}</div>
          {facts.length > 0 && <div className="small hs-facts-inline">{facts.map((f) => `${f.label}: ${f.value}`).join(' · ')}</div>}
        </span>
      </button>
    </li>
  )
}

function ItemSheet({ item, onOpen, onClose }: { item: Item; onOpen(id: string): void; onClose(): void }) {
  const { data, patch, remove, create, nameOf } = useHouse()
  const [was] = useState(item)
  const [draft, setDraft] = useState(item)
  const [newCat, setNewCat] = useState('')
  const [newInside, setNewInside] = useState('')
  const [picking, setPicking] = useState(false)
  /** The purchase just picked: the server only sends along the ones that are saved with a thing. */
  const [bought, setBought] = useState<Txn | null>(null)
  const facts = data.facts.filter((f) => f.item_id === item.id)
  const txn = [bought, ...data.itemTxns].find((t) => t && t.id === draft.budget_txn_id)
  const inside = data.items.filter((i) => i.in_item_id === item.id)
  const jobs = data.jobs.filter((j) => j.item_id === item.id)
  const upkeep = data.maintenance.filter((m) => m.item_id === item.id)
  const notInto = useMemo(() => itemAndInside(data.items, item.id), [data.items, item.id])
  /** Something in a bin is wherever the bin is. */
  const bin = data.items.find((i) => i.id === draft.in_item_id)
  const outer = useMemo(() => {
    let at = bin
    for (let i = 0; at?.in_item_id && i < 30; i++) at = data.items.find((x) => x.id === at!.in_item_id) ?? at
    return at
  }, [bin, data.items])

  /** Save what was changed; false when it has no name. */
  const keep = () => {
    let category_id = draft.category_id
    if (category_id === '__new' && newCat.trim()) {
      const existing = data.categories.find((c) => c.name.toLowerCase() === newCat.trim().toLowerCase())
      category_id = existing?.id ?? create<Category>('categories', { name: newCat.trim(), position: data.categories.length + 1 })
    } else if (category_id === '__new') category_id = null
    const { name, in_item_id, place_id, quantity, notes, budget_txn_id } = draft
    if (!name.trim()) return false
    patch('items', item.id, changes<Item>(was, { name: name.trim(), in_item_id, place_id: bin ? null : place_id, quantity, notes, budget_txn_id, category_id }))
    addInside()
    return true
  }
  const save = () => void (keep() && onClose())
  const addInside = () => {
    if (!newInside.trim()) return
    create<Item>('items', { ...NEW_THING, name: newInside.trim(), in_item_id: item.id })
    setNewInside('')
  }

  return (
    <Sheet title={item.name} onClose={onClose} onSubmit={save} onDelete={() => remove('items', item.id)} draft={[draft, newCat, newInside]}>
      <div className="hs-form">
        <Field label="Name" wide>
          <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} required />
        </Field>
        <Field label="Place">
          <PlaceSelect value={bin ? (outer?.place_id ?? null) : draft.place_id} onChange={(v) => setDraft({ ...draft, place_id: v, in_item_id: null })} empty="Place unknown" />
          {bin && <span className="small">It's wherever {bin.name} is. Choose another place to take it out.</span>}
        </Field>
        <Field label="Inside (bin or box)">
          <ItemSelect value={draft.in_item_id} onChange={(v) => setDraft({ ...draft, in_item_id: v, place_id: v ? null : (outer?.place_id ?? draft.place_id) })} filter={(id) => !notInto.has(id)} />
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
          <input type="number" inputMode="numeric" min={0} value={draft.quantity} onChange={(e) => setDraft({ ...draft, quantity: Math.max(0, Math.round(Number(e.target.value)) || 0) })} />
        </Field>
        <Field label="Notes" wide>
          <textarea rows={2} value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} />
        </Field>
      </div>

      <FactsEditor facts={facts} newFact={{ item_id: item.id, place_id: null, topic: 'size' }} />

      <div className="hs-facts">
        <div className="small">
          <strong>Inside</strong> <span className="muted">if it's a bin, box or drawer: what's in it</span>
        </div>
        {inside.length > 0 && (
          <div className="hs-inline">
            {inside.map((i) => (
              <button key={i.id} type="button" className="small" onClick={() => keep() && onOpen(i.id)}>
                {i.name}
              </button>
            ))}
          </div>
        )}
        <div className="hs-quick">
          <input
            placeholder={`Add something in ${item.name}…`}
            value={newInside}
            onChange={(e) => setNewInside(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && newInside.trim() && (e.preventDefault(), addInside())}
          />
          <button type="button" className="small" onClick={addInside} disabled={!newInside.trim()}>
            Add
          </button>
        </div>
      </div>

      {jobs.length + upkeep.length > 0 && (
        <div className="hs-facts small">
          <strong>Repairs and maintenance</strong>
          {jobs.map((j) => (
            <span key={j.id}>
              <Link to={`/house/jobs?open=${j.id}`} onClick={keep}>
                {j.title}
              </Link>{' '}
              <span className="muted">· {j.done_on ? onDate(j.done_on) : STATUSES.find((s) => s.id === j.status)?.label}</span>
            </span>
          ))}
          {upkeep.map((m) => (
            <span key={m.id}>
              <Link to={`/house/maintenance?open=${m.id}`} onClick={keep}>
                {m.name}
              </Link>{' '}
              <span className="muted">· {[m.due_string ?? 'No schedule', m.last_done_at && `last done ${onDay(m.last_done_at)}`].filter(Boolean).join(' · ')}</span>
            </span>
          ))}
        </div>
      )}

      <div className="hs-inline small">
        <strong>Purchase:</strong>
        {draft.budget_txn_id ? (
          <>
            <span>{txn ? `${onDate(txn.date)} · ${txn.description} · ${money(txn.amount_cents)}` : 'Linked Budget purchase'}</span>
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
        Added{item.created_by ? ` by ${nameOf(item.created_by)}` : ''} {onDay(item.created_at)}
        {item.updated_at > item.created_at && `, changed${item.updated_by ? ` by ${nameOf(item.updated_by)}` : ''} ${onDay(item.updated_at)}`}
      </p>
      {picking && (
        <TxnPicker
          onClose={() => setPicking(false)}
          onPick={(t) => {
            setBought(t)
            setDraft({ ...draft, budget_txn_id: t.id })
            setPicking(false)
          }}
        />
      )}
    </Sheet>
  )
}

/** Edit facts in place: label, value, delete; plus a row to add one. Each is saved when you leave it. */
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
  const enterSaves = (e: React.KeyboardEvent<HTMLInputElement>) => e.key === 'Enter' && (e.preventDefault(), e.currentTarget.blur())
  return (
    <div className="hs-facts">
      <div className="small">
        <strong>Facts</strong> <span className="muted">sizes, part numbers, paint, settings</span>
      </div>
      {facts.map((f) => (
        <div key={f.id} className="hs-fact-row">
          <input defaultValue={f.label} aria-label="Fact" onKeyDown={enterSaves} onBlur={(e) => e.target.value.trim() && e.target.value !== f.label && patch('facts', f.id, { label: e.target.value.trim() })} />
          <input defaultValue={f.value} aria-label={`Value of ${f.label}`} onKeyDown={enterSaves} onBlur={(e) => e.target.value !== f.value && patch('facts', f.id, { value: e.target.value })} />
          <button type="button" className="icon" aria-label={`Delete ${f.label}`} onClick={() => remove('facts', f.id)}>
            ✕
          </button>
        </div>
      ))}
      {/* A fact that's all typed in is added when you go on to something else, like Save. */}
      <div className="hs-fact-row" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && value.trim() && add()}>
        <input placeholder="e.g. Socket size" aria-label="New fact" value={label} onChange={(e) => setLabel(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), add())} />
        <input placeholder="e.g. 10 mm" aria-label="Value of the new fact" value={value} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), add())} />
        <button type="button" className="small" onClick={add} disabled={!label.trim()}>
          Add
        </button>
      </div>
    </div>
  )
}

function PlaceSheet({ place, onClose, onDeleted }: { place: Partial<Place>; onClose(): void; onDeleted(): void }) {
  const { data, create, patch, remove } = useHouse()
  const [draft, setDraft] = useState<Partial<Place>>({ name: '', notes: '', ...place })
  const exclude = place.id ? placeAndInside(data.places, place.id) : undefined
  const facts = place.id ? data.facts.filter((f) => f.place_id === place.id && !f.item_id) : []
  const already = data.places.find((p) => p.id !== place.id && (p.parent_id ?? null) === (draft.parent_id ?? null) && plain(p.name) === plain(draft.name ?? '').trim())

  const save = () => {
    const name = draft.name?.trim()
    if (!name) return
    const kind: PlaceKind = draft.parent_id ? 'spot' : draft.kind === 'outside' ? 'outside' : 'room'
    const row = { name, parent_id: draft.parent_id ?? null, kind, notes: draft.notes ?? '' }
    if (place.id) patch('places', place.id, changes<Place>(place, row))
    else create<Place>('places', { id: newId(), ...row, position: Date.now() / 1000 })
    onClose()
  }
  return (
    <Sheet
      title={place.id ? `Edit ${place.name}` : draft.parent_id ? 'New spot' : draft.kind === 'outside' ? 'New outside area' : 'New room'}
      onClose={onClose}
      onSubmit={save}
      onDelete={place.id ? () => (remove('places', place.id!), onDeleted()) : undefined}
      draft={draft}
    >
      <div className="hs-form">
        <Field label="Name" wide>
          <input autoFocus={!place.id} value={draft.name ?? ''} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder={draft.parent_id ? 'e.g. Top shelf' : 'e.g. Garage'} required />
          {already && <span className="small neg">There's already a place called {placePath(data.places, already.id)}.</span>}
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
      {place.id && <FactsEditor facts={facts} newFact={{ item_id: null, place_id: place.id, topic: 'other' }} />}
    </Sheet>
  )
}

/** Rename, add and delete categories. Each change is saved when you leave its field. */
function CategoriesSheet({ onClose }: { onClose(): void }) {
  const { data, create, patch, remove } = useHouse()
  const toast = useToast()
  const [name, setName] = useState('')
  const taken = (n: string, except?: string) => data.categories.some((c) => c.id !== except && c.name.toLowerCase() === n.toLowerCase())
  const rename = (c: Category, field: HTMLInputElement) => {
    const n = field.value.trim()
    if (n && n !== c.name && !taken(n, c.id)) return patch('categories', c.id, { name: n })
    if (n !== c.name && n) toast(`There's already a category called ${n}.`, { bad: true })
    field.value = c.name
  }
  const add = () => {
    const n = name.trim()
    if (!n) return
    if (taken(n)) return void toast(`There's already a category called ${n}.`, { bad: true })
    create<Category>('categories', { name: n, position: Math.max(0, ...data.categories.map((c) => c.position)) + 1 })
    setName('')
  }
  return (
    <Sheet title="Categories" onClose={onClose}>
      <p className="muted small">Change a name and it changes on every thing. Deleting a category keeps its things.</p>
      <div className="hs-cats">
        {data.categories.map((c) => {
          const n = data.items.filter((i) => i.category_id === c.id).length
          return (
            <div key={c.id} className="hs-cat">
              <input defaultValue={c.name} aria-label={c.name} onBlur={(e) => rename(c, e.target)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
              <span className="muted small num">{n ? `${n} thing${n === 1 ? '' : 's'}` : ''}</span>
              <button type="button" className="icon" aria-label={`Delete ${c.name}`} onClick={() => remove('categories', c.id)}>
                ✕
              </button>
            </div>
          )
        })}
        <div className="hs-cat">
          <input placeholder="New category" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), add())} />
          <button type="button" className="small" onClick={add} disabled={!name.trim()}>
            Add
          </button>
        </div>
      </div>
    </Sheet>
  )
}
