import { useEffect, useRef, useState } from 'react'
import { COLORS } from '../lib/model'
import { useRoutines } from '../lib/store'
import { EMOJI_CHOICES } from '../lib/templates'
import { DAY_NAMES, EVERY_DAY, WEEKDAYS, WEEKENDS, WEEK_ORDER, hasDay, toggleDay } from '../lib/time'

/** Button showing an emoji; opens a small grid to pick another or type one. */
export function EmojiButton({ value, onChange, size = 'md', label = 'Change icon' }: { value: string; onChange(v: string): void; size?: 'sm' | 'md' | 'lg'; label?: string }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])
  return (
    <div className="rt-pop-wrap" ref={ref}>
      <button type="button" className={`rt-emoji-btn ${size}`} aria-label={label} title={label} onClick={() => setOpen(!open)}>
        {value || '＋'}
      </button>
      {open && (
        <div className="rt-pop emoji-grid" role="dialog">
          {EMOJI_CHOICES.map((e) => (
            <button
              key={e}
              type="button"
              onClick={() => {
                onChange(e)
                setOpen(false)
              }}
            >
              {e}
            </button>
          ))}
          <input
            aria-label="Type any emoji"
            placeholder="Type any emoji"
            maxLength={8}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                const v = (e.target as HTMLInputElement).value.trim()
                if (v) onChange(v)
                setOpen(false)
              }
              if (e.key === 'Escape') setOpen(false)
            }}
          />
          {value && (
            <button
              type="button"
              className="link small wide"
              onClick={() => {
                onChange('')
                setOpen(false)
              }}
            >
              No icon
            </button>
          )}
        </div>
      )}
    </div>
  )
}

export function DaysPicker({ value, onChange }: { value: number; onChange(v: number): void }) {
  const presets: [string, number][] = [
    ['Every day', EVERY_DAY],
    ['Weekdays', WEEKDAYS],
    ['Weekends', WEEKENDS],
  ]
  return (
    <div className="rt-days">
      <div className="rt-day-chips">
        {WEEK_ORDER.map((d) => (
          <button key={d} type="button" className={hasDay(value, d) ? 'on' : ''} aria-pressed={hasDay(value, d)} onClick={() => onChange(toggleDay(value, d))}>
            {DAY_NAMES[d][0]}
            <span className="sr">{DAY_NAMES[d].slice(1)}</span>
          </button>
        ))}
      </div>
      <div className="rt-presets">
        {presets.map(([label, mask]) => (
          <button key={label} type="button" className={`link small ${value === mask ? 'on' : ''}`} onClick={() => onChange(mask)}>
            {label}
          </button>
        ))}
        {value !== 0 && (
          <button type="button" className="link small" onClick={() => onChange(0)}>
            Not scheduled
          </button>
        )}
      </div>
    </div>
  )
}

export function ColorPicker({ value, onChange }: { value: string; onChange(v: string): void }) {
  return (
    <div className="rt-colors">
      {Object.entries(COLORS).map(([k, c]) => (
        <button
          key={k}
          type="button"
          className={value === k ? 'on' : ''}
          style={{ background: c }}
          aria-label={k}
          title={k}
          onClick={() => onChange(k)}
        />
      ))}
    </div>
  )
}

export const colorOf = (k: string) => COLORS[k] ?? COLORS.green

export function Toasts() {
  const { toasts, dismissToast } = useRoutines()
  if (!toasts.length) return null
  return (
    <div className="toasts rt-toasts" role="status">
      {toasts.map((t) => (
        <div key={t.id} className="toast">
          <span>{t.text}</span>
          {t.action && (
            <button
              type="button"
              className="link"
              onClick={() => {
                t.action!.run()
                dismissToast(t.id)
              }}
            >
              {t.action.label}
            </button>
          )}
          <button type="button" className="icon" aria-label="Dismiss" onClick={() => dismissToast(t.id)}>
            ×
          </button>
        </div>
      ))}
    </div>
  )
}

/** Inline text that turns into an input on click. */
export function InlineText({
  value,
  onSave,
  className,
  placeholder,
  label,
}: {
  value: string
  onSave(v: string): void
  className?: string
  placeholder?: string
  label: string
}) {
  const [editing, setEditing] = useState(false)
  const [v, setV] = useState(value)
  useEffect(() => setV(value), [value])
  if (!editing)
    return (
      <button type="button" className={`rt-inline ${className ?? ''} ${value ? '' : 'empty'}`} onClick={() => setEditing(true)} title={`Edit ${label.toLowerCase()}`}>
        {value || placeholder}
      </button>
    )
  const done = () => {
    setEditing(false)
    if (v.trim() !== value) onSave(v.trim())
  }
  return (
    <input
      className={`rt-inline-input ${className ?? ''}`}
      aria-label={label}
      autoFocus
      value={v}
      placeholder={placeholder}
      onChange={(e) => setV(e.target.value)}
      onBlur={done}
      onKeyDown={(e) => {
        if (e.key === 'Enter') done()
        if (e.key === 'Escape') {
          setV(value)
          setEditing(false)
        }
      }}
    />
  )
}
