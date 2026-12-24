import { useLayoutEffect, useRef } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { RunList } from '../components/Runs'
import { colorOf } from '../components/bits'
import { breaksOf, byHand, completionRate, daysOff, runsBy, runsFor, streaks } from '../lib/derive'
import type { Routine, Run } from '../lib/model'
import { useRoutines } from '../lib/store'
import { addDays, humanDuration, shortDuration, weekday } from '../lib/time'

/** How far back the numbers look. */
const SPANS = [
  { days: 7, label: '7 days' },
  { days: 28, label: '28 days' },
  { days: 365, label: '12 months' },
]

export function StatsPage() {
  const { data, today, stepsOf, updateStep } = useRoutines()
  const [params, setParams] = useSearchParams()
  const routineId = params.get('routine') ?? ''
  const whoParam = params.get('who') ?? data.me ?? 'all'
  const who = whoParam === 'all' ? '' : whoParam
  const routine = data.routines.find((r) => r.id === routineId)
  const set = (k: string, v: string) => {
    const p = new URLSearchParams(params)
    if (v) p.set(k, v)
    else p.delete(k)
    setParams(p, { replace: true })
  }
  const span = SPANS.find((x) => String(x.days) === params.get('days')) ?? SPANS[1]
  /** What counts for the plan and the streaks; the rest is about what this person did. */
  const all = runsFor(data.runs, who || null, data.routines)
  const runs = runsBy(data.runs, who || null).filter((r) => !routineId || r.routine_id === routineId)
  const done = runs.filter((r) => r.status === 'done')
  const routines = data.routines.filter((r) => !r.archived)
  const offOf = (r: Routine) => daysOff(breaksOf(data.breaks, r, who || r.owner))
  const from = addDays(today, 1 - span.days)
  /** What got done from one day to another. */
  const between = (first: string, last: string) => {
    const list = done.filter((r) => r.local_date >= first && r.local_date <= last)
    const rates = (routine ? [routine] : routines).filter((r) => r.days_mask).map((r) => completionRate(all, r, first, last, today, offOf(r)))
    const planned = rates.reduce((a, x) => a + x.scheduled, 0)
    return { count: list.length, sec: list.reduce((a, r) => a + r.actual_sec, 0), planned, pct: planned ? Math.round((rates.reduce((a, x) => a + x.done, 0) / planned) * 100) : null }
  }
  const nowIn = between(from, today)
  // Only a little more than a year is kept in the browser, so 12 months has nothing before it.
  const before = span.days < 365 && done.some((r) => r.local_date < from) ? between(addDays(from, -span.days), addDays(from, -1)) : null
  const st = routine && streaks(all, routine, today, offOf(routine))

  return (
    <div className="rt-page wide">
      <div className="rt-head">
        <h1>Stats</h1>
        <select value={routineId} onChange={(e) => set('routine', e.target.value)} aria-label="Routine">
          <option value="">All routines</option>
          {data.routines.map((r) => (
            <option key={r.id} value={r.id}>
              {r.emoji} {r.name}
            </option>
          ))}
        </select>
        <select value={whoParam} onChange={(e) => set('who', e.target.value)} aria-label="Person">
          <option value="all">Everyone</option>
          {data.people.map((p) => (
            <option key={p.email} value={p.email}>
              {p.name}
            </option>
          ))}
        </select>
        <div className="seg rt-seg rt-span">
          {SPANS.map((x) => (
            <button key={x.days} type="button" className={x === span ? 'on' : ''} aria-pressed={x === span} onClick={() => set('days', String(x.days))}>
              {x.label}
            </button>
          ))}
        </div>
      </div>

      <div className="rt-kpis">
        <div className="card">
          <strong>{nowIn.count}</strong>
          <span className="muted small">finished in {span.label}</span>
          {before && <Change by={nowIn.count - before.count} />}
        </div>
        <div className="card">
          <strong>{humanDuration(nowIn.sec)}</strong>
          <span className="muted small">spent in {span.label}</span>
          {before && <Change by={nowIn.sec - before.sec} words={humanDuration} />}
        </div>
        {nowIn.pct !== null && (
          <div className="card">
            <strong>{nowIn.pct}%</strong>
            <span className="muted small">of {nowIn.planned} planned</span>
            {before?.pct != null && <Change by={nowIn.pct - before.pct} words={(n) => `${n} points`} />}
          </div>
        )}
        {st && (
          <div className="card">
            <strong>🔥 {st.current}</strong>
            <span className="muted small">current streak (best {st.best})</span>
          </div>
        )}
      </div>
      {before && <p className="muted small">Compared to the {span.label} before.</p>}

      <h2 className="rt-sub">Past year</h2>
      <Heatmap runs={done} today={today} />

      {!routine && routines.length > 0 && (
        <>
          <h2 className="rt-sub">By routine</h2>
          <table className="rt-table">
            <thead>
              <tr>
                <th>Routine</th>
                <th>Streak</th>
                <th>Best</th>
                <th>Last {span.label}</th>
                <th>Average time</th>
              </tr>
            </thead>
            <tbody>
              {routines.map((r) => {
                const st = streaks(all, r, today, offOf(r))
                const rate = completionRate(all, r, from, today, today, offOf(r))
                const mine = all.filter((x) => x.routine_id === r.id && x.status === 'done' && x.local_date >= from && !byHand(x))
                const avg = mine.length ? mine.reduce((a, x) => a + x.actual_sec, 0) / mine.length : null
                const planned = stepsOf(r.id).reduce((a, s) => a + s.duration_sec, 0)
                return (
                  <tr key={r.id}>
                    <td>
                      <button type="button" className="link" onClick={() => set('routine', r.id)}>
                        {r.emoji} {r.name}
                      </button>
                    </td>
                    <td>{st.current ? `🔥 ${st.current}` : '0'}</td>
                    <td>{st.best}</td>
                    <td>
                      {rate.scheduled ? (
                        <span className="rt-rate">
                          <span style={{ width: `${(rate.done / rate.scheduled) * 100}%`, background: colorOf(r.color) }} />
                        </span>
                      ) : null}{' '}
                      {rate.scheduled ? `${Math.round((rate.done / rate.scheduled) * 100)}%` : `${rate.done} runs`}
                    </td>
                    <td>
                      {avg === null ? '—' : humanDuration(avg)} <span className="muted small">/ {humanDuration(planned)} planned</span>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </>
      )}

      {routine && (
        <>
          <h2 className="rt-sub">
            Time insights <span className="muted small">how long each step really takes (last 90 days, everyone)</span>
          </h2>
          <table className="rt-table">
            <thead>
              <tr>
                <th>Step</th>
                <th>Planned</th>
                <th>Average</th>
                <th>Fastest</th>
                <th>Skipped</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {stepsOf(routine.id).map((s) => {
                const st = data.stepStats.find((x) => x.step_id === s.id)
                const diff = st?.avg_sec != null && s.duration_sec ? st.avg_sec - s.duration_sec : 0
                return (
                  <tr key={s.id}>
                    <td>
                      {s.emoji} {s.name}
                    </td>
                    <td>{s.duration_sec ? shortDuration(s.duration_sec) : '—'}</td>
                    <td className={diff > s.duration_sec * 0.15 ? 'bad' : diff < -s.duration_sec * 0.15 ? 'good' : ''}>{st?.avg_sec != null ? shortDuration(st.avg_sec) : '—'}</td>
                    <td>{st?.best_sec != null ? shortDuration(st.best_sec) : '—'}</td>
                    <td>{st ? `${st.skipped} of ${st.times}` : '—'}</td>
                    <td>
                      {st?.avg_sec != null && Math.abs(diff) >= 15 && (
                        <button type="button" className="link small" onClick={() => updateStep(s.id, { duration_sec: Math.round(st.avg_sec! / 15) * 15 || 15 })}>
                          Use {shortDuration(Math.round(st.avg_sec / 15) * 15 || 15)}
                        </button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <p className="small">
            <Link to={`/routines/r/${routine.id}`}>Open {routine.name}</Link>
          </p>
        </>
      )}

      <h2 className="rt-sub">History</h2>
      {!runs.length && <p className="muted">No runs yet. Start a routine and it shows up here.</p>}
      <RunList runs={runs.slice(0, 60)} />
    </div>
  )
}

/** More or less than in the days before. */
function Change({ by, words = String }: { by: number; words?(n: number): string }) {
  if (!by) return <span className="muted small">same as before</span>
  return (
    <span className={`small ${by > 0 ? 'good' : 'muted'}`}>
      {by > 0 ? '▲' : '▼'} {words(Math.abs(by))} {by > 0 ? 'more' : 'less'}
    </span>
  )
}

function Heatmap({ runs, today }: { runs: Run[]; today: string }) {
  const counts = new Map<string, number>()
  for (const r of runs) counts.set(r.local_date, (counts.get(r.local_date) ?? 0) + 1)
  // 53 weeks ending this week, Monday-first rows.
  const end = addDays(today, 6 - ((weekday(today) + 6) % 7))
  const start = addDays(end, -53 * 7 + 1)
  const weeks: string[][] = []
  for (let d = start; d <= end; d = addDays(d, 1)) {
    if (!weeks.length || weeks[weeks.length - 1].length === 7) weeks.push([])
    weeks[weeks.length - 1].push(d)
  }
  const max = Math.max(1, ...counts.values())
  const active = [...counts.keys()].filter((d) => d >= start).length
  // Wider than a phone: start at the newest weeks.
  const wrap = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (wrap.current) wrap.current.scrollLeft = wrap.current.scrollWidth
  }, [])
  return (
    <div className="rt-heat-wrap" ref={wrap}>
      <div className="rt-heat" role="img" aria-label={`${active} active days in the past year`}>
        {weeks.map((w, i) => (
          <div key={i} className="col">
            {w.map((d) => {
              const n = counts.get(d) ?? 0
              const level = d > today ? -1 : n === 0 ? 0 : Math.min(4, Math.ceil((n / max) * 4))
              return <span key={d} className={`l${level}`} title={`${d}: ${n} finished`} />
            })}
          </div>
        ))}
      </div>
      <div className="muted small">{active} active days in the past year</div>
    </div>
  )
}
