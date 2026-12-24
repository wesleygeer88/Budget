import { useState } from 'react'
import { Link } from 'react-router-dom'
import { colorOf } from '../components/bits'
import { byTime, finishTime, runsFor, scheduledOn, stepCount, streaks, todayState, totalSec, type TodayState } from '../lib/derive'
import type { Routine } from '../lib/model'
import { useNow, useRoutines } from '../lib/store'
import { formatTime, humanDuration, minutesOf } from '../lib/time'

const STATE_LABEL: Record<TodayState, string> = {
  done: 'Done',
  partial: 'Started',
  now: 'Time to start',
  later: 'Later',
  missed: 'Missed',
  anytime: 'Any time',
}

function NotifyPrompt() {
  const [perm, setPerm] = useState(() => ('Notification' in window ? Notification.permission : 'denied'))
  if (perm !== 'default') return null
  return (
    <div className="rt-notice">
      <span>🔔 Get a reminder when it's time to start a routine (while the app is open in a tab).</span>
      <button type="button" className="small" onClick={() => Notification.requestPermission().then(setPerm)}>
        Turn on reminders
      </button>
    </div>
  )
}

export function TodayPage() {
  const { data, today, stepsOf, startRoutine, mine, play } = useRoutines()
  const now = useNow(30000)
  const [everyone, setEveryone] = useState(false)
  const d = new Date(now)
  const nowMin = d.getHours() * 60 + d.getMinutes()
  const myRuns = runsFor(data.runs, data.me)
  const list = data.routines.filter((r) => !r.archived && (everyone || mine(r)))
  const todays = list.filter((r) => scheduledOn(r, today)).sort(byTime)
  const others = list.filter((r) => !scheduledOn(r, today)).sort(byTime)
  const stateOf = (r: Routine) => todayState(r, stepsOf(r.id), everyone ? data.runs : myRuns, today, nowMin)
  const next = todays.find((r) => ['now', 'later', 'partial', 'anytime'].includes(stateOf(r)))
  const doneCount = todays.filter((r) => stateOf(r) === 'done').length

  return (
    <div className="rt-page">
      <div className="rt-head">
        <h1>Today</h1>
        <span className="muted">{d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}</span>
        <div className="seg rt-seg">
          <button type="button" className={!everyone ? 'on' : ''} onClick={() => setEveryone(false)}>
            Mine
          </button>
          <button type="button" className={everyone ? 'on' : ''} onClick={() => setEveryone(true)}>
            Everyone's
          </button>
        </div>
      </div>
      <NotifyPrompt />

      {!data.routines.length ? (
        <div className="card rt-empty">
          <div className="big">🌅</div>
          <h2>Build your first routine</h2>
          <p className="muted">A routine is a short list of steps, each with a timer. Play it and the app walks you through one step at a time.</p>
          <Link to="/routines/new" className="button primary">
            New routine
          </Link>
        </div>
      ) : (
        <>
          {next && !play && <UpNext routine={next} state={stateOf(next)} nowMin={nowMin} onStart={() => startRoutine(next.id)} />}
          {todays.length > 0 && (
            <section>
              <h2 className="rt-sub">
                Scheduled today <span className="muted">{doneCount}/{todays.length} done</span>
              </h2>
              <div className="rt-today-bar" aria-hidden>
                <span style={{ width: `${(doneCount / todays.length) * 100}%` }} />
              </div>
              <ul className="rt-list">
                {todays.map((r) => (
                  <RoutineRow key={r.id} r={r} state={stateOf(r)} />
                ))}
              </ul>
            </section>
          )}
          {others.length > 0 && (
            <section>
              <h2 className="rt-sub">Not scheduled today</h2>
              <ul className="rt-list">
                {others.map((r) => (
                  <RoutineRow key={r.id} r={r} state={stateOf(r) === 'done' || stateOf(r) === 'partial' ? stateOf(r) : 'anytime'} />
                ))}
              </ul>
            </section>
          )}
          {!todays.length && <p className="muted">Nothing is scheduled for today. Pick days for a routine on its page, or start one any time.</p>}
        </>
      )}
    </div>
  )
}

function UpNext({ routine: r, state, nowMin, onStart }: { routine: Routine; state: TodayState; nowMin: number; onStart(): void }) {
  const { stepsOf, data, today } = useRoutines()
  const steps = stepsOf(r.id)
  const fin = finishTime(r, steps)
  const st = streaks(runsFor(data.runs, data.me), r, today)
  let when = 'Whenever you are ready'
  if (r.start_time) {
    const diff = minutesOf(r.start_time) - nowMin
    when = diff > 0 ? `Starts in ${humanDuration(diff * 60)}, at ${formatTime(r.start_time)}` : diff === 0 ? 'Starts now' : `Was due at ${formatTime(r.start_time)}`
  }
  return (
    <div className={`rt-upnext-card ${state === 'now' ? 'due' : ''}`} style={{ ['--rt-color' as string]: colorOf(r.color) }}>
      <div className="rt-upnext-emoji">{r.emoji}</div>
      <div className="rt-upnext-main">
        <div className="rt-upnext-label">{state === 'now' ? 'Time to start' : 'Up next'}</div>
        <Link to={`/routines/r/${r.id}`} className="rt-upnext-name">
          {r.name}
        </Link>
        <div className="muted small">
          {r.cue && <>{r.cue} · </>}
          {when} · {stepCount(steps.length)} · {humanDuration(totalSec(steps))}
          {fin && <> · done by {formatTime(fin)}</>}
          {st.current > 1 && <> · 🔥 {st.current} in a row</>}
        </div>
      </div>
      <button type="button" className="primary rt-start" onClick={onStart} disabled={!steps.length}>
        ▶ Start
      </button>
    </div>
  )
}

function RoutineRow({ r, state }: { r: Routine; state: TodayState }) {
  const { stepsOf, startRoutine, nameOf } = useRoutines()
  const steps = stepsOf(r.id)
  return (
    <li className={`rt-row state-${state}`} style={{ ['--rt-color' as string]: colorOf(r.color) }}>
      <span className="rt-row-time">{r.start_time ? formatTime(r.start_time) : '—'}</span>
      <span className="rt-row-emoji">{r.emoji}</span>
      <Link to={`/routines/r/${r.id}`} className="rt-row-main">
        <span className="rt-row-name">{r.name}</span>
        <span className="muted small">
          {stepCount(steps.length)} · {humanDuration(totalSec(steps))}
          {r.owner && <> · {nameOf(r.owner)}</>}
        </span>
      </Link>
      <span className={`rt-state ${state}`}>{state === 'done' ? '✓ Done' : STATE_LABEL[state]}</span>
      <button type="button" className="small rt-play" onClick={() => startRoutine(r.id)} disabled={!steps.length} title="Start">
        ▶
      </button>
    </li>
  )
}
