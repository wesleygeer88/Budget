import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import type { Txn } from '../lib/model'
import { money, placeTree } from '../lib/places'
import { useHouse } from '../lib/store'

/** A centered dialog on desktop, a bottom sheet on phones. */
export function Sheet({ title, onClose, onSubmit, children, footer }: { title: string; onClose(): void; onSubmit?(): void; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', k)
    return () => document.removeEventListener('keydown', k)
  }, [onClose])
  const submit = (e: FormEvent) => {
    e.preventDefault()
    onSubmit?.()
  }
  return (
    <div className="sheet-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="sheet hs-sheet" onSubmit={submit} role="dialog" aria-label={title}>
        <h2 className="hs-sheet-title">{title}</h2>
        {children}
        <div className="row-buttons hs-sheet-foot">
          {footer}
          <span className="hs-push" />
          <button type="button" onClick={onClose}>
            {onSubmit ? 'Cancel' : 'Close'}
          </button>
          {onSubmit && (
            <button type="submit" className="primary">
              Save
            </button>
          )}
        </div>
      </form>
    </div>
  )
}

export function Field({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <label className={`hs-field${wide ? ' wide' : ''}`}>
      <span>{label}</span>
      {children}
    </label>
  )
}

/** Pick a place from the tree. */
export function PlaceSelect({ value, onChange, exclude, empty = 'No place' }: { value: string | null; onChange(v: string | null): void; exclude?: Set<string>; empty?: string }) {
  const { data } = useHouse()
  return (
    <select value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
      <option value="">{empty}</option>
      {placeTree(data.places)
        .filter(({ place }) => !exclude?.has(place.id))
        .map(({ place, depth }) => (
          <option key={place.id} value={place.id}>
            {'   '.repeat(depth)}
            {place.name}
          </option>
        ))}
    </select>
  )
}

export function ItemSelect({ value, onChange, empty = 'None', filter }: { value: string | null; onChange(v: string | null): void; empty?: string; filter?(id: string): boolean }) {
  const { data } = useHouse()
  return (
    <select value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
      <option value="">{empty}</option>
      {data.items
        .filter((i) => !filter || filter(i.id))
        .map((i) => (
          <option key={i.id} value={i.id}>
            {i.name}
          </option>
        ))}
    </select>
  )
}

/** Search Budget expenses and pick one. */
export function TxnPicker({ onPick, onClose }: { onPick(t: Txn): void; onClose(): void }) {
  const { searchTxns } = useHouse()
  const [q, setQ] = useState('')
  const [list, setList] = useState<Txn[] | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    const t = setTimeout(() => {
      searchTxns(q)
        .then((l) => (setList(l), setError('')))
        .catch((e: Error) => setError(e.message))
    }, 250)
    return () => clearTimeout(t)
  }, [q, searchTxns])
  return (
    <Sheet title="Link a Budget purchase" onClose={onClose}>
      <input autoFocus placeholder="Search description or category" value={q} onChange={(e) => setQ(e.target.value)} />
      {error && <p className="bad small">{error}</p>}
      <ul className="hs-list hs-pick">
        {list?.map((t) => (
          <li key={t.id}>
            <button type="button" className="hs-row-btn" onClick={() => onPick(t)}>
              <span className="muted small">{t.date}</span>
              <span className="hs-grow">{t.description || '(no description)'}</span>
              <span className="muted small">{t.category}</span>
              <span className="num">{money(t.amount_cents)}</span>
            </button>
          </li>
        ))}
        {list && !list.length && <li className="muted small">No expenses match.</li>}
      </ul>
    </Sheet>
  )
}

export function Empty({ icon, title, children }: { icon: string; title: string; children?: ReactNode }) {
  return (
    <div className="hs-empty">
      <div className="big" aria-hidden>
        {icon}
      </div>
      <h3>{title}</h3>
      {children}
    </div>
  )
}

export function Toast() {
  const { toast } = useHouse()
  return toast ? <div className="hs-toast" role="status">{toast}</div> : null
}
