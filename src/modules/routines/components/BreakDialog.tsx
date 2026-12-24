import { useState } from 'react'
import { Dialog } from '../../../core/Dialog'
import type { Routine } from '../lib/model'
import { useRoutines } from '../lib/store'
import { addDays, shortDay, weekday } from '../lib/time'

/** Days off from one routine, or from all of the person's own. */
export function BreakDialog({ routine, onClose }: { routine?: Routine; onClose(): void }) {
  const { data, today, mine, takeBreak } = useRoutines()
  const all = data.routines.filter((r) => !r.archived && mine(r))
  const [everything, setEverything] = useState(!routine)
  const [from, setFrom] = useState(today)
  const [to, setTo] = useState(addDays(today, 6))
  const start = from || today
  const quick: [string, string][] = [
    [start === today ? 'Just today' : 'Just that day', start],
    // On a Sunday that's the same day.
    ...(weekday(start) ? [['Until Sunday', addDays(start, 7 - weekday(start))] as [string, string]] : []),
    ['1 week', addDays(start, 6)],
    ['2 weeks', addDays(start, 13)],
  ]
  const wrong = !from || !to || to < from
  return (
    <Dialog
      title="Take a break"
      onClose={onClose}
      onSubmit={() => {
        if (wrong) return
        takeBreak(everything || !routine ? all.map((r) => r.id) : [routine.id], from, to)
        onClose()
      }}
    >
      <p className="muted small">Days off don't break a streak, don't count as missed, and have no reminders. You can still start a routine on any of them.</p>
      {routine && all.length > 1 && (
        <div className="seg rt-break-which">
          <button type="button" className={everything ? '' : 'on'} aria-pressed={!everything} onClick={() => setEverything(false)}>
            {routine.emoji} {routine.name}
          </button>
          <button type="button" className={everything ? 'on' : ''} aria-pressed={everything} onClick={() => setEverything(true)}>
            All my routines
          </button>
        </div>
      )}
      <div className="rt-field-row">
        <label className="rt-field">
          <span>First day off</span>
          <input
            type="date"
            value={from}
            onChange={(e) => {
              setFrom(e.target.value)
              if (e.target.value && to < e.target.value) setTo(e.target.value)
            }}
          />
        </label>
        <label className="rt-field">
          <span>Last day off</span>
          <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
        </label>
      </div>
      <div className="rt-quick">
        {quick.map(([label, date]) => (
          <button key={label} type="button" className={`rt-chip ${to === date ? 'on' : ''}`} onClick={() => setTo(date)}>
            {label}
          </button>
        ))}
      </div>
      <p className="small">{wrong ? 'Pick a first and a last day.' : `Back on ${shortDay(addDays(to, 1))}.`}</p>
      <div className="ask-foot">
        <button type="button" onClick={onClose}>
          Cancel
        </button>
        <button type="submit" className="primary" disabled={wrong || (everything && !all.length)}>
          Take a break
        </button>
      </div>
    </Dialog>
  )
}
