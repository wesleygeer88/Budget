import { useEffect, useState } from 'react'
import { Dialog } from '../../../core/Dialog'
import { api } from '../../../core/server'
import { byHand, stepCount } from '../lib/derive'
import type { Run, RunStep } from '../lib/model'
import { useRoutines } from '../lib/store'
import { humanDuration, shortDuration } from '../lib/time'

/** When it was done; what was marked as done has a day, but no time. */
const when = (run: Run, more: Intl.DateTimeFormatOptions = {}) =>
  new Date(run.started_at).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', ...(byHand(run) ? {} : { hour: 'numeric', minute: '2-digit' }), ...more })

const ended = (run: Run) => (run.status === 'done' ? 'Finished' : run.steps_done + run.steps_skipped < run.steps_total ? 'Stopped part way' : 'Just one step')

/** Times a routine was played, newest first; press one to see how each step went. */
export function RunList({ runs, named = true }: { runs: Run[]; named?: boolean }) {
  const { nameOf } = useRoutines()
  const [open, setOpen] = useState<Run | null>(null)
  return (
    <>
      <ul className="plain-list rt-history">
        {runs.map((x) => (
          <li key={x.id}>
            <button type="button" className={`rt-run ${named ? 'named' : ''}`} onClick={() => setOpen(x)}>
              <span title={ended(x)}>{x.status === 'done' ? '✓' : '◐'}</span>
              {named && (
                <span className="name">
                  {x.routine_emoji} {x.routine_name}
                </span>
              )}
              <span className="when">{when(x)}</span>
              <span className="figures">
                {byHand(x) ? 'marked as done' : `${x.steps_done}/${stepCount(x.steps_total)} · ${humanDuration(x.actual_sec)}`}
                <span className="by">{nameOf(x.run_by)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {open && <RunDialog run={open} onClose={() => setOpen(null)} />}
    </>
  )
}

function RunDialog({ run, onClose }: { run: Run; onClose(): void }) {
  const { deleteRun, nameOf } = useRoutines()
  const [steps, setSteps] = useState<RunStep[] | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    api<{ steps: RunStep[] }>('GET', `/routines/runs/${run.id}`)
      .then((j) => setSteps(j.steps))
      .catch((e: Error) => setErr(e.message))
  }, [run.id])
  return (
    <Dialog title={`${run.routine_emoji} ${run.routine_name}`} label="Run details" onClose={onClose}>
      <p className="muted small">
        {when(run, { year: 'numeric' })} · {nameOf(run.run_by)} · {ended(run)}
      </p>
      <p className="muted small">{byHand(run) ? 'Marked as done, without playing it. It has no times.' : `Took ${humanDuration(run.actual_sec)}, planned ${humanDuration(run.planned_sec)}.`}</p>
      {err && <p className="bad">Couldn't load the steps: {err}</p>}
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
                <td>{s.planned_sec ? shortDuration(s.planned_sec) : '—'}</td>
                <td className={s.outcome === 'done' && s.planned_sec && s.actual_sec > s.planned_sec ? 'bad' : ''}>
                  {s.outcome === 'done' ? (byHand(run) ? '✓' : shortDuration(s.actual_sec)) : s.outcome === 'skipped' ? 'skipped' : 'not reached'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="ask-foot">
        <button
          type="button"
          className="danger push-left"
          onClick={() => {
            deleteRun(run.id)
            onClose()
          }}
        >
          Delete this run
        </button>
        <button type="button" className="primary" onClick={onClose}>
          Close
        </button>
      </div>
    </Dialog>
  )
}
