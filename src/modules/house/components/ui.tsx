import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Dialog } from '../../../core/Dialog'
import type { Txn } from '../lib/model'
import { money, placeTree } from '../lib/places'
import { useHouse } from '../lib/store'
import { callLink, onDate, siteName, webLink } from '../lib/words'

/**
 * A House window: a form with Cancel and Save, or something to pick from with Close. Pass what's being edited as
 * `draft`, so closing it by accident asks before throwing away what was typed. `onDelete` adds a Delete button; the
 * store offers Undo afterwards.
 */
export function Sheet({
  title,
  onClose,
  onSubmit,
  onDelete,
  draft,
  children,
}: {
  title: string
  onClose(): void
  onSubmit?(): void
  onDelete?(): void
  draft?: unknown
  children: ReactNode
}) {
  const now = JSON.stringify(draft)
  const first = useRef(now)
  return (
    <Dialog title={title} onClose={onClose} onSubmit={onSubmit} dirty={now !== first.current} className="hs-sheet">
      {children}
      <div className="row-buttons hs-sheet-foot">
        {onDelete && (
          <button
            type="button"
            className="danger"
            onClick={() => {
              onDelete()
              onClose()
            }}
          >
            Delete
          </button>
        )}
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
    </Dialog>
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

/** One tap to call, write or look up. Nothing when there's nothing to link to. */
export function Reach({ phone, email, website }: { phone?: string; email?: string; website?: string }) {
  if (!phone && !email && !website) return null
  return (
    <div className="hs-reach">
      {phone && <a href={callLink(phone)}>📞 {phone}</a>}
      {email && <a href={`mailto:${email.trim()}`}>✉️ {email}</a>}
      {website && (
        <a href={webLink(website.trim())} target="_blank" rel="noreferrer">
          🔗 {siteName(website.trim())}
        </a>
      )}
    </div>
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
              <span className="muted small">{onDate(t.date)}</span>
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
