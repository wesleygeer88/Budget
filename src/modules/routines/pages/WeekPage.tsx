import { useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { colorOf } from '../components/bits'
import { breaksOf, byTime, daysOff, lanes, madeOn, runsFor, totalSec } from '../lib/derive'
import type { Routine } from '../lib/model'
import { useNow, useRoutines } from '../lib/store'
import { addDays, formatTime, hasDay, minutesOf, weekday } from '../lib/time'

const HOUR_PX = 44
/** Shorter routines are still drawn this tall, so their name fits. */
const MIN_PX = 22

/** Visual week planner: each scheduled routine placed at its start time, as tall as it is long. */
export function WeekPage() {
  const { data, today, stepsOf, mine } = useRoutines()
  const now = useNow(60000)
  const [offset, setOffset] = useState(0)
  const [everyone, setEveryone] = useState(true)
  // Monday of the shown week.
  const monday = addDays(today, -((weekday(today) + 6) % 7) + offset * 7)
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i))
  const list = data.routines.filter((r) => !r.archived && (everyone || mine(r)))
  const timed = list.filter((r) => r.start_time && r.days_mask)
  const untimed = list.filter((r) => !r.start_time && r.days_mask).sort(byTime)
  const lenMin = (r: Routine) => Math.max(10, Math.round(totalSec(stepsOf(r.id)) / 60))
  const starts = timed.map((r) => minutesOf(r.start_time!))
  const ends = timed.map((r) => minutesOf(r.start_time!) + lenMin(r))
  const fromH = Math.max(0, Math.min(6, ...starts.map((m) => Math.floor(m / 60))))
  const toH = Math.min(24, Math.max(22, ...ends.map((m) => Math.ceil(m / 60))))
  const hours = Array.from({ length: toH - fromH }, (_, i) => fromH + i)
  const runs = runsFor(data.runs, everyone ? null : data.me, data.routines)
  const doneOn = (r: Routine, date: string) => runs.find((x) => x.routine_id === r.id && x.local_date === date)
  const offOn = (r: Routine, date: string) => daysOff(breaksOf(data.breaks, r, r.owner ?? data.me))(date)
  const d = new Date(now)
  const nowMin = d.getHours() * 60 + d.getMinutes()
  /** Start and end as drawn, in minutes. */
  const span = (r: Routine): [number, number] => {
    const start = minutesOf(r.start_time!)
    return [start, start + Math.max(lenMin(r), (MIN_PX / HOUR_PX) * 60)]
  }

  // On a phone the week is wider than the screen: open it at today (other weeks at Monday).
  const grid = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = grid.current
    if (!el) return
    const day = el.querySelector('.rt-week-day.today')
    const hours = el.querySelector('.rt-week-corner')
    el.scrollLeft = 0
    if (day && hours) el.scrollLeft = day.getBoundingClientRect().left - hours.getBoundingClientRect().right
  }, [offset])

  return (
    <div className="rt-page wide">
      <div className="rt-head">
        <h1>Week</h1>
        <div className="rt-weeknav">
          <button type="button" className="small" onClick={() => setOffset(offset - 1)} aria-label="Previous week">
            ‹
          </button>
          <button type="button" className="small" onClick={() => setOffset(0)} disabled={offset === 0}>
            This week
          </button>
          <button type="button" className="small" onClick={() => setOffset(offset + 1)} aria-label="Next week">
            ›
          </button>
        </div>
        <div className="seg rt-seg">
          <button type="button" className={!everyone ? 'on' : ''} onClick={() => setEveryone(false)}>
            Mine
          </button>
          <button type="button" className={everyone ? 'on' : ''} onClick={() => setEveryone(true)}>
            Everyone's
          </button>
        </div>
      </div>
      <div className="rt-week" ref={grid} style={{ ['--hour' as string]: `${HOUR_PX}px` }}>
        <div className="rt-week-corner" />
        {days.map((date) => {
          const [y, m, dd] = date.split('-').map(Number)
          return (
            <div key={date} className={`rt-week-day ${date === today ? 'today' : ''}`}>
              <span>{new Date(y, m - 1, dd).toLocaleDateString([], { weekday: 'short' })}</span>
              <strong>{dd}</strong>
            </div>
          )
        })}
        <div className="rt-week-label">Any time</div>
        {days.map((date) => (
          <div key={date} className="rt-week-anytime">
            {untimed
              .filter((r) => hasDay(r.days_mask, weekday(date)))
              .map((r) => (
                <Block key={r.id} r={r} done={!!doneOn(r, date)} off={offOn(r, date)} past={date < today && date >= madeOn(r)} />
              ))}
          </div>
        ))}
        <div className="rt-week-hours">
          {hours.map((h) => (
            <div key={h} style={{ height: HOUR_PX }}>
              {formatTime(`${String(h).padStart(2, '0')}:00`).replace(':00', '')}
            </div>
          ))}
        </div>
        {days.map((date) => (
          <div key={date} className={`rt-week-col ${date === today ? 'today' : ''}`} style={{ height: hours.length * HOUR_PX }}>
            {hours.map((h) => (
              <div key={h} className="rt-week-line" style={{ top: (h - fromH) * HOUR_PX }} />
            ))}
            {date === today && nowMin >= fromH * 60 && nowMin <= toH * 60 && <div className="rt-week-now" style={{ top: ((nowMin - fromH * 60) / 60) * HOUR_PX }} />}
            {lanes(
              timed.filter((r) => hasDay(r.days_mask, weekday(date))),
              span,
            ).map(({ item: r, lane, of }) => {
              const top = ((minutesOf(r.start_time!) - fromH * 60) / 60) * HOUR_PX
              const height = Math.max(MIN_PX, (lenMin(r) / 60) * HOUR_PX - 2)
              const place = { top, height, left: `calc(${(lane / of) * 100}% + 2px)`, width: `calc(${100 / of}% - 4px)` }
              return <Block key={r.id} r={r} done={!!doneOn(r, date)} off={offOn(r, date)} past={date < today && date >= madeOn(r)} style={place} />
            })}
          </div>
        ))}
      </div>
      {!list.some((r) => r.days_mask) && (
        <p className="muted">
          No routine has days set yet. Open a routine and pick its days under <em>Schedule and settings</em>.
        </p>
      )}
    </div>
  )
}

function Block({ r, done, off, past, style }: { r: Routine; done: boolean; off: boolean; past: boolean; style?: React.CSSProperties }) {
  return (
    <Link
      to={`/routines/r/${r.id}`}
      className={`rt-block ${done ? 'done' : off ? 'off' : past ? 'missed' : ''} ${style ? 'abs' : ''}`}
      style={{ ...style, ['--rt-color' as string]: colorOf(r.color) }}
      title={`${r.name}${r.start_time ? ` at ${formatTime(r.start_time)}` : ''}${done ? ' (done)' : off ? ' (day off)' : ''}`}
    >
      <span>{done ? '✓' : r.emoji}</span> <span className="n">{r.name}</span>
      {r.start_time && <span className="t">{formatTime(r.start_time)}</span>}
    </Link>
  )
}
