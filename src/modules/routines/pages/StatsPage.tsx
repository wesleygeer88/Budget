import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { colorOf } from '../components/bits'
import { completionRate, runsFor, streaks } from '../lib/derive'
import type { Run, RunStep } from '../lib/model'
import { useRoutines } from '../lib/store'
import { addDays, humanDuration, shortDuration, weekday } from '../lib/time'

export function StatsPage() {
  const { data, today, stepsOf, updateStep, nameOf } = useRoutines()
  const [params, setParams] = useSearchParams()
  const routineId = params.get('routine') ?? ''
  const whoParam = params.get('who') ?? data.me ?? 'all'
  const who = whoParam === 'all' ? '' : whoParam
  const [openRun, setOpenRun] = useState<Run | null>(null)
  const routine = data.routines.find((r) => r.id === routineId)
  const set = (k: string, v: string) => {
    const p = new URLSearchParams(params)
    if (v) p.set(k, v)
    else p.delete(k)
    setParams(p, { replace: true })
  }
  const runs = runsFor(data.runs, who || null).filter((r) => !routineId || r.routine_id === routineId)
  const done = runs.filter((r) => r.status === 'done')
  const weekStart = addDays(today, -((weekday(today) + 6) % 7))
  const thisWeek = done.filter((r) => r.local_date >= weekStart).length
  const last30 = done.filter((r) => r.local_date > addDays(today, -30))
  const timeSpent = last30.reduce((a, r) => a + r.actual_sec, 0)
  const routines = data.routines.filter((r) => !r.archived)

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
      </div>

      <div className="rt-kpis">
        <div className="card">
          <strong>{thisWeek}</strong>
          <span className="muted small">finished this week</span>
        </div>
        <div className="card">
          <strong>{last30.length}</strong>
          <span className="muted small">finished in 30 days</span>
        </div>
        <div className="card">
          <strong>{humanDuration(timeSpent)}</strong>
          <span className="muted small">spent in 30 days</span>
        </div>
        {routine && (
          <div className="card">
            <strong>🔥 {streaks(runs, routine, today).current}</strong>
            <span className="muted small">current streak (best {streaks(runs, routine, today).best})</span>
          </div>
        )}
      </div>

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
                <th>Last 30 days</th>
                <th>Average time</th>
              </tr>
            </thead>
            <tbody>
              {routines.map((r) => {
                const rr = runsFor(data.runs, who || null)
                const st = streaks(rr, r, today)
                const rate = completionRate(rr, r, today)
                const mine = rr.filter((x) => x.routine_id === r.id && x.status === 'done')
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
                const diff = st?.avg_sec != null ? st.avg_sec - s.duration_sec : 0
                return (
                  <tr key={s.id}>
                    <td>
                      {s.emoji} {s.name}
                    </td>
                    <td>{shortDuration(s.duration_sec)}</td>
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
      <ul className="plain-list rt-history">
        {runs.slice(0, 60).map((x) => (
          <li key={x.id}>
            <button type="button" className="rt-history-btn" onClick={() => setOpenRun(x)}>
              <span>{x.status === 'done' ? '✓' : '◐'}</span>
              <span>
                {x.routine_emoji} {x.routine_name}
              </span>
              <span className="muted small">
                {new Date(x.started_at).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
              </span>
              <span className="muted small push">
                {x.steps_done}/{x.steps_total} · {humanDuration(x.actual_sec)} · {nameOf(x.run_by)}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {openRun && <RunDialog run={openRun} onClose={() => setOpenRun(null)} />}
    </div>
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
  return (
    <div className="rt-heat-wrap">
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

function RunDialog({ run, onClose }: { run: Run; onClose(): void }) {
  const { deleteRun, nameOf } = useRoutines()
  const [steps, setSteps] = useState<RunStep[] | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    fetch(`/api/routines/runs/${run.id}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`Error ${r.status}`))))
      .then((j: { steps: RunStep[] }) => setSteps(j.steps))
      .catch((e) => setErr((e as Error).message))
  }, [run.id])
  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div className="dialog rt-run-dialog" role="dialog" aria-label="Run details" onClick={(e) => e.stopPropagation()}>
        <div className="rt-run-head">
          <h2>
            {run.routine_emoji} {run.routine_name}
          </h2>
          <button type="button" className="icon" aria-label="Close" onClick={onClose}>
            ×
          </button>
        </div>
        <p className="muted small">
          {new Date(run.started_at).toLocaleString()} · {nameOf(run.run_by)} · {run.status === 'done' ? 'Finished' : 'Stopped part way'}
        </p>
        {err && <p className="bad">{err}</p>}
        {!steps && !err && <p className="muted">Loading…</p>}
        {steps && (
          <table className="rt-table">
            <thead>
              <tr>
                <th>Step</th>
                <th>Planned</th>
                <th>Took</th>
              </tr>
            </thead>
            <tbody>
              {steps.map((s) => (
                <tr key={s.id} className={s.outcome}>
                  <td>
                    {s.emoji} {s.name}
                    {s.postponed ? <span className="rt-tag">later</span> : null}
                  </td>
                  <td>{shortDuration(s.planned_sec)}</td>
                  <td className={s.outcome === 'done' && s.actual_sec > s.planned_sec ? 'bad' : ''}>
                    {s.outcome === 'done' ? shortDuration(s.actual_sec) : s.outcome === 'skipped' ? 'skipped' : 'not reached'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="rt-confirm-actions">
          <button
            type="button"
            className="danger small"
            onClick={() => {
              deleteRun(run.id)
              onClose()
            }}
          >
            Delete this run
          </button>
          <button type="button" className="primary small" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  )
}
