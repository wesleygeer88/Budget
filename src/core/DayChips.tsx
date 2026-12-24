import { DAY_NAMES, hasDay, toggleDay, WEEK_ORDER } from './days'

/** Seven round buttons, Monday first, to pick days of the week. The value has a bit per day: 1 = Sunday ... 64 = Saturday. */
export function DayChips({ value, onChange }: { value: number; onChange(v: number): void }) {
  return (
    <div className="day-chips">
      {WEEK_ORDER.map((d) => (
        <button key={d} type="button" className={hasDay(value, d) ? 'on' : ''} aria-pressed={hasDay(value, d)} onClick={() => onChange(toggleDay(value, d))}>
          {DAY_NAMES[d][0]}
          <span className="sr-only">{DAY_NAMES[d].slice(1)}</span>
        </button>
      ))}
    </div>
  )
}
