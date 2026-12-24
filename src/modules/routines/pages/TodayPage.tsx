import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Popover } from '../../../core/Popover'
import { NotifyPrompt } from '../../../core/reminders'
import { BreakDialog } from '../components/BreakDialog'
import { colorOf } from '../components/bits'
import { breakNow, breaksOf, byTime, daysOff, finishTime, runsFor, scheduledOn, stepCount, streaks, todayState, totalSec, type TodayState } from '../lib/derive'
import type { Break, Routine } from '../lib/model'
import { useNow, useRoutines } from '../lib/store'
import { addDays, formatTime, humanDuration, minutesOf, shortDay } from '../lib/time'

const STATE_LABEL: Record<TodayState, string> = {
  done: 'Done',
  partial: 'Started',
  now: 'Time to start',
  later: 'Later',
  missed: 'Missed',
  anytime: 'Any time',
  off: 'Day off',
}

export function TodayPage() {
  const { data, today, stepsOf, startRoutine, mine, play } = useRoutines()
  const now = useNow(30000)
  const [everyone, setEveryone] = useState(false)
  /** The break window: for one routine, or for all of them. */
  const [breaking, setBreaking] = useState<Routine | 'all' | null>(null)
  const d = new Date(now)
  const nowMin = d.getHours() * 60 + d.getMinutes()
  const myRuns = runsFor(data.runs, data.me, data.routines)
  const list = data.routines.filter((r) => !r.archived && (everyone || mine(r)))
  const todays = list.filter((r) => scheduledOn(r, today)).sort(byTime)
  const others = list.filter((r) => !scheduledOn(r, today)).sort(byTime)
  const breakOf = (r: Routine) => breakNow(data.breaks, r, r.owner ?? data.me, today)
  const stateOf = (r: Routine) => todayState(r, stepsOf(r.id), everyone ? data.runs : myRuns, today, nowMin, !!breakOf(r))
  const next = todays.find((r) => ['now', 'later', 'partial', 'anytime'].includes(stateOf(r)))
  const doneCount = todays.filter((r) => stateOf(r) === 'done').length
  // Days off aren't part of what's left to do, and go to the end of the list.
  const off = todays.filter((r) => stateOf(r) === 'off')
  const toDo = todays.length - off.length
  const row = (r: Routine, state = stateOf(r)) => <RoutineRow key={r.id} r={r} state={state} away={breakOf(r)} onBreak={() => setBreaking(r)} />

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
        {data.routines.length > 0 && (
          <Popover button="⋯" className="icon" title="More" align="right">
            {(close) => (
              <div className="menu">
                <button
                  type="button"
                  onClick={() => {
                    close()
                    setBreaking('all')
                  }}
                >
                  🌴 Take a break from all my routines…
                </button>
              </div>
            )}
          </Popover>
        )}
      </div>
      <NotifyPrompt>Also get a notification when it's time to start a routine, while the app is open in a tab.</NotifyPrompt>
      <Away />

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
                Scheduled today{' '}
                {toDo > 0 && (
                  <span className="muted">
                    {doneCount}/{toDo} done
                  </span>
                )}
              </h2>
              {toDo > 0 && (
                <div className="rt-today-bar" aria-hidden>
                  <span style={{ width: `${(doneCount / toDo) * 100}%` }} />
                </div>
              )}
              <ul className="rt-list">{[...todays.filter((r) => !off.includes(r)), ...off].map((r) => row(r))}</ul>
            </section>
          )}
          {others.length > 0 && (
            <section>
              <h2 className="rt-sub">Not scheduled today</h2>
              <ul className="rt-list">{others.map((r) => row(r, ['done', 'partial', 'off'].includes(stateOf(r)) ? stateOf(r) : 'anytime'))}</ul>
            </section>
          )}
          {!todays.length && <p className="muted">Nothing is scheduled for today. Pick days for a routine on its page, or start one any time.</p>}
        </>
      )}
      {breaking && <BreakDialog routine={breaking === 'all' ? undefined : breaking} onClose={() => setBreaking(null)} />}
    </div>
  )
}

/** On a break of more than a day: from what, until when, and a way back. */
function Away() {
  const { data, today, mine, endBreak } = useRoutines()
  const away = data.routines
    .filter((r) => !r.archived && mine(r))
    .flatMap((r) => {
      const b = breakNow(data.breaks, r, data.me, today)
      return b && b.from_date !== b.to_date ? [{ r, b }] : []
    })
  if (!away.length) return null
  const names = away.length > 3 ? `${away.length} routines` : away.map((x) => x.r.name).join(away.length === 2 ? ' and ' : ', ')
  const until = away[0].b.to_date
  return (
    <div className="notice">
      <span>
        🌴 On a break from {names}
        {away.every((x) => x.b.to_date === until) && `, back ${shortDay(addDays(until, 1))}`}.
      </span>
      <button type="button" className="small" onClick={() => endBreak(away.map((x) => x.r.id))}>
        End the break
      </button>
    </div>
  )
}

function UpNext({ routine: r, state, nowMin, onStart }: { routine: Routine; state: TodayState; nowMin: number; onStart(): void }) {
  const { stepsOf, data, today, otherDid } = useRoutines()
  const steps = stepsOf(r.id)
  const other = otherDid(r)
  const fin = finishTime(r, steps)
  const st = streaks(runsFor(data.runs, data.me, data.routines), r, today, daysOff(breaksOf(data.breaks, r, data.me)))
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
        {other && <div className="rt-other small">✓ {other}</div>}
      </div>
      <button type="button" className="primary rt-start" onClick={onStart} disabled={!steps.length}>
        ▶ Start
      </button>
    </div>
  )
}

function RoutineRow({ r, state, away, onBreak }: { r: Routine; state: TodayState; away?: Break; onBreak(): void }) {
  const { stepsOf, startRoutine, nameOf, mine, today, takeBreak, endBreak, markDone, otherDid, play } = useRoutines()
  const steps = stepsOf(r.id)
  const other = otherDid(r)
  const skipped = away && away.from_date === away.to_date
  const label = state === 'done' ? '✓ Done' : state === 'off' ? (skipped ? 'Skipped' : 'On a break') : STATE_LABEL[state]
  return (
    <li className={`rt-row state-${state}`} style={{ ['--rt-color' as string]: colorOf(r.color) }}>
      <span className="rt-row-time">{r.start_time ? formatTime(r.start_time) : '—'}</span>
      <span className="rt-row-emoji">{r.emoji}</span>
      <Link to={`/routines/r/${r.id}`} className="rt-row-main">
        <span className="rt-row-name">{r.name}</span>
        <span className="muted small">
          {r.start_time && <span className="rt-row-at">{formatTime(r.start_time)} · </span>}
          {stepCount(steps.length)} · {humanDuration(totalSec(steps))}
          {r.owner && <> · {nameOf(r.owner)}</>}
        </span>
        {other && <span className="rt-other small">✓ {other}</span>}
      </Link>
      <span className={`rt-state ${state}`}>{label}</span>
      <button type="button" className="small rt-play" onClick={() => startRoutine(r.id)} disabled={!steps.length} title="Start" aria-label={`Start ${r.name}`}>
        ▶
      </button>
      {mine(r) && (
        <Popover button="⋯" className="icon" title={`More for ${r.name}`} align="right">
          {(close) => {
            const item = (text: string, run: () => void) => (
              <button
                type="button"
                onClick={() => {
                  close()
                  run()
                }}
              >
                {text}
              </button>
            )
            return (
              <div className="menu">
                {state !== 'done' && play?.routineId !== r.id && item('Mark as done', () => markDone(r.id, today))}
                {away ? item(skipped ? 'Do it today after all' : 'End the break', () => endBreak([r.id])) : state !== 'done' && item('Skip today', () => takeBreak([r.id], today, today))}
                {item('Take a break…', onBreak)}
              </div>
            )
          }}
        </Popover>
      )}
    </li>
  )
}
