import { useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { money } from '../lib/format'

export interface BarItem {
  id: string
  name: string
  /** Short line beside the amount. */
  meta?: ReactNode
  value: number
  /** What a full bar means: a bank's full size or a goal's target. No full size = no bar. */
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
 * One row per item: the name with its amount beside it, then a bar underneath. Every bar is the same
 * width and fills to how much of its full size is saved. Below zero, the bar is empty and turns red.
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
        const vars = {
          '--fill': full > 0 ? clamp01(v / full) : 0,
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
              <span className="bar-name">{item.name}</span>
              <span className={`bar-amount ${v < 0 ? 'neg' : v > 0 ? 'pos' : ''}`}>{amountLabel(v)}</span>
              {item.meta && <span className="bar-meta">{item.meta}</span>}
            </div>
            {full > 0 && (
              <div className={`bar-track ${v < 0 ? 'below' : ''}`} style={vars}>
                {v > 0 && <div className="bar-fill" />}
                {item.marker != null && item.marker > 0 && <div className="bar-marker" />}
              </div>
            )}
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
