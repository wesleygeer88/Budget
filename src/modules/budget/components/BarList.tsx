import { useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { money } from '../lib/format'

export interface BarItem {
  id: string
  name: string
  /** Short line under the name. */
  meta?: ReactNode
  value: number
  /** Light bar from zero to here: a bank's full size or a goal's target. */
  track?: number
  /** Dashed tick at this amount: where a goal should be by now. */
  marker?: number
  /** Label/value lines shown when you point at or tap the row. */
  details: [string, string][]
}

/** Amount as shown at the end of a bar, with a real minus sign. */
const barLabel = (v: number) => money(v).replace('-', '−')

const clamp01 = (n: number) => Math.min(1, Math.max(0, n))

/**
 * One bar per row with its amount printed at the bar's end. Bars grow right from a zero line when
 * positive and left (in red) when negative.
 * - scale "shared": every row uses the same scale, so bars compare across rows (banks).
 * - scale "row": each row runs from zero to its own track (goals, each against its target).
 */
export function BarList({ items, scale, label }: { items: BarItem[]; scale: 'shared' | 'row'; label: string }) {
  const [tip, setTip] = useState<{ item: BarItem; x: number; y: number; below: boolean } | null>(null)

  const sharedMin = Math.min(0, ...items.map((i) => i.value))
  const sharedMax = Math.max(0, ...items.map((i) => Math.max(i.value, i.track ?? 0, i.marker ?? 0)))
  const anyNeg = items.some((i) => i.value < 0)
  // Room beside the bars for the amounts, sized to the longest one on each side (in ch: digits are 1ch wide).
  const longest = (vals: number[]) => Math.max(0, ...vals.map((v) => barLabel(v).length))
  const gl = anyNeg ? `calc(${longest(items.filter((i) => i.value < 0).map((i) => i.value))}ch + 10px)` : '0px'
  const gr = `calc(${longest(items.filter((i) => i.value >= 0).map((i) => i.value))}ch + 10px)`

  const show = (item: BarItem, el: HTMLElement, clientX?: number) => {
    const r = el.getBoundingClientRect()
    const below = r.top < 150
    const x = Math.min(window.innerWidth - 130, Math.max(130, clientX ?? r.left + r.width / 2))
    setTip({ item, x, y: below ? r.bottom + 6 : r.top - 6, below })
  }

  return (
    <div className="bar-list" role="list" aria-label={label} style={{ '--gl': gl, '--gr': gr } as CSSProperties}>
      {scale === 'shared' && anyNeg && (
        <div className="bar-row bar-key" aria-hidden>
          <div />
          <div className="bar-plot" style={{ '--z': (0 - sharedMin) / (sharedMax - sharedMin || 1) } as CSSProperties}>
            <span className="bar-key-neg">← Below zero</span>
            <span className="bar-key-pos">Saved →</span>
          </div>
        </div>
      )}
      {items.map((item) => {
        const min = scale === 'row' ? Math.min(0, item.value) : sharedMin
        const max = scale === 'row' ? Math.max(0, item.value, item.track ?? 0, item.marker ?? 0) : sharedMax
        const span = max - min || 1
        const at = (v: number) => clamp01((v - min) / span)
        const z = at(0)
        const v = item.value
        const neg = v < 0
        const vars = {
          '--z': z,
          '--a': at(Math.min(0, v)),
          '--b': at(Math.max(0, v)),
          '--t': at(item.track ?? 0),
          '--m': at(item.marker ?? 0),
        } as CSSProperties
        const aria = `${item.name}: ${money(v)}. ${item.details.map(([k, d]) => `${k} ${d}`).join('. ')}`
        return (
          <div
            key={item.id}
            className="bar-row"
            role="listitem"
            tabIndex={0}
            aria-label={aria}
            onMouseEnter={(e) => show(item, e.currentTarget, e.clientX)}
            onMouseMove={(e) => show(item, e.currentTarget, e.clientX)}
            onMouseLeave={() => setTip(null)}
            onFocus={(e) => show(item, e.currentTarget)}
            onBlur={() => setTip(null)}
          >
            <div className="bar-head">
              <div className="bar-name">{item.name}</div>
              {item.meta && <div className="bar-meta">{item.meta}</div>}
            </div>
            <div className="bar-plot" style={vars}>
              <div className="bar-zero" />
              {item.track != null && item.track > 0 && <div className="bar-track" />}
              {v !== 0 && <div className={`bar-fill ${neg ? 'neg' : 'pos'}`} />}
              {item.marker != null && item.marker > 0 && <div className="bar-marker" />}
              <span className={`bar-value ${neg ? 'to-left' : 'to-right'}`}>{barLabel(v)}</span>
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
