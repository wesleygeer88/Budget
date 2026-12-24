import { useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { money } from '../lib/format'

export interface BarItem {
  id: string
  name: string
  /** Short line beside the amount. */
  meta?: ReactNode
  value: number
  /** What a full bar means: a bank's full size or a goal's target. With none, the bar is all green above zero. */
  full?: number
  /** Dashed tick at this amount: where a goal should be by now. */
  marker?: number
  /** Label/value lines shown when you point at or tap the row. */
  details: [string, string][]
}

/** Amount with a real minus sign. */
const amountLabel = (v: number) => money(v).replace('-', '−')

const clamp01 = (n: number) => Math.min(1, Math.max(0, n))

/**
 * One row per item: the name with its amount beside it, then a gray bar underneath, the same width on every
 * row. It fills green to how much of the full size is saved; with no full size it is all green above zero.
 * At or below zero the bar is empty.
 */
export function BarList({ items, label }: { items: BarItem[]; label: string }) {
  const [tip, setTip] = useState<{ item: BarItem; x: number; y: number; below: boolean } | null>(null)

  const show = (item: BarItem, el: HTMLElement, clientX?: number) => {
    const r = el.getBoundingClientRect()
    const below = r.top < 150
    const x = Math.min(window.innerWidth - 130, Math.max(130, clientX ?? r.left + r.width / 2))
    setTip({ item, x, y: below ? r.bottom + 6 : r.top - 6, below })
  }

  return (
    <div className="bar-list" role="list" aria-label={label}>
      {items.map((item) => {
        const v = item.value
        const full = item.full ?? 0
        const fill = full > 0 ? clamp01(v / full) : v > 0 ? 1 : 0
        const vars = {
          '--fill': fill,
          '--m': full > 0 ? clamp01((item.marker ?? 0) / full) : 0,
        } as CSSProperties
        const aria = `${item.name}: ${money(v)}. ${item.details.map(([k, d]) => `${k} ${d}`).join('. ')}`
        return (
          <div
            key={item.id}
            className="bar-row"
            role="listitem"
            tabIndex={0}
            aria-label={aria}
            // Mouse: details follow the pointer. Touch: a tap focuses the row, and the details stay until
            // you tap somewhere else (phones send a fake "pointer left" right after a tap, so ignore touch here).
            onPointerEnter={(e) => e.pointerType === 'mouse' && show(item, e.currentTarget, e.clientX)}
            onPointerMove={(e) => e.pointerType === 'mouse' && show(item, e.currentTarget, e.clientX)}
            onPointerLeave={(e) => e.pointerType === 'mouse' && setTip(null)}
            onFocus={(e) => show(item, e.currentTarget)}
            onBlur={() => setTip(null)}
          >
            <div className="bar-head">
              <Link to={`/budget/banks/${item.id}`} className="bar-name" title={`${item.name}, month by month`}>
                {item.name}
              </Link>
              <span className={`bar-amount ${v < 0 ? 'neg' : v > 0 ? 'pos' : ''}`}>{amountLabel(v)}</span>
              {item.meta && <span className="bar-meta">{item.meta}</span>}
            </div>
            <div className={`bar-track ${v < 0 ? 'below' : ''}`} style={vars}>
              {fill > 0 && <div className="bar-fill" />}
              {item.marker != null && item.marker > 0 && <div className="bar-marker" />}
            </div>
          </div>
        )
      })}
      {tip &&
        createPortal(
          <div className={`bar-tip ${tip.below ? 'below' : ''}`} style={{ left: tip.x, top: tip.y }} role="tooltip">
            <strong>{tip.item.name}</strong>
            <dl>
              {tip.item.details.map(([k, d]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{d}</dd>
                </div>
              ))}
            </dl>
          </div>,
          document.body,
        )}
    </div>
  )
}
