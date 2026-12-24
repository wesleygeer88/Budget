import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Dialog } from '../../../core/Dialog'
import { dialogOpen, useBack } from '../../../core/dialogKeys'
import type { Run } from '../lib/model'
import { addTime, aheadBy, backStep, completeStep, doLater, isFinished, jumpTo, pause, remainingPlanned, resume, skipStep, stepElapsed, stepRemaining } from '../lib/player'
import { useNow, useRoutines } from '../lib/store'
import { clock, humanDuration, shortDuration } from '../lib/time'
import { colorOf } from './bits'

/** A short two-note chime when a step's time is up. */
function chime() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const ctx = new Ctx()
    ;[880, 1175].forEach((f, i) => {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.frequency.value = f
      o.type = 'sine'
      const t = ctx.currentTime + i * 0.22
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(0.25, t + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6)
      o.connect(g).connect(ctx.destination)
      o.start(t)
      o.stop(t + 0.65)
    })
    setTimeout(() => ctx.close(), 1500)
  } catch {
    /* no sound available */
  }
}

const SOUND_KEY = 'life-app.routines.sound'

/** Keep the screen from going dark while `on`. */
function useScreenOn(on: boolean) {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let over = false
    // Leaving the app lets go of the lock, so ask again on coming back.
    const ask = async () => {
      if (document.visibilityState !== 'visible') return
      try {
        const l = await navigator.wakeLock.request('screen')
        if (over) void l.release()
        else lock = l
      } catch {
        /* not allowed right now, e.g. low battery */
      }
    }
    void ask()
    document.addEventListener('visibilitychange', ask)
    return () => {
      over = true
      document.removeEventListener('visibilitychange', ask)
      void lock?.release()
    }
  }, [on])
}

/** The routine being played: full screen, or shrunk to a bar at the bottom. */
export function PlayerOverlay() {
  const { play, endPlay } = useRoutines()
  const [small, setSmall] = useState(false)
  const [summary, setSummary] = useState<Run | null>(null)

  useEffect(() => {
    if (play) setSmall(false)
  }, [play?.runId]) // eslint-disable-line react-hooks/exhaustive-deps

  // Going to another page (with Search, or a link) makes room for it.
  const { pathname } = useLocation()
  const page = useRef(pathname)
  useEffect(() => {
    if (page.current !== pathname) setSmall(true)
    page.current = pathname
  }, [pathname])

  const saved = useRef<string | null>(null)
  useEffect(() => {
    if (play && isFinished(play) && saved.current !== play.runId) {
      saved.current = play.runId
      setSummary(endPlay(true))
    }
  }, [play, endPlay])

  if (summary) return <Summary run={summary} onClose={() => setSummary(null)} />
  if (!play || isFinished(play)) return null
  return small ? <MiniPlayer onExpand={() => setSmall(false)} /> : <Player onShrink={() => setSmall(true)} onStop={(save) => setSummary(endPlay(save))} />
}

function Player({ onShrink, onStop }: { onShrink(): void; onStop(save: boolean): void }) {
  const { play, setPlay, data } = useRoutines()
  const now = useNow(250)
  const [confirmStop, setConfirmStop] = useState(false)
  const [sound, setSound] = useState(() => localStorage.getItem(SOUND_KEY) !== 'off')
  const chimed = useRef<string | null>(null)
  const body = useRef<HTMLDivElement>(null)
  const p = play!
  const cur = p.queue[0]
  const left = stepRemaining(p, now)
  const routine = data.routines.find((r) => r.id === p.routineId)
  const color = colorOf(routine?.color ?? 'green')
  const paused = p.pausedAt !== null
  useScreenOn(!paused)
  useBack(onShrink)

  // Chime once when the current step's time runs out; notify too if the tab is in the background.
  useEffect(() => {
    if (!cur || left > 0 || paused || chimed.current === cur.key || cur.planned_sec === 0) return
    chimed.current = cur.key
    if (sound) chime()
    if (document.visibilityState !== 'visible' && 'Notification' in window && Notification.permission === 'granted') {
      new Notification(`${cur.emoji} ${cur.name}: time's up`, { body: 'Check it off to start the next step.', tag: 'routine-step' })
    }
  }, [left, cur, paused, sound])

  // The time left in the browser tab, for when you're in another one.
  const tabTitle = `${clock(left)} · ${cur?.name ?? ''}`
  useEffect(() => {
    const before = document.title
    return () => {
      document.title = before
    }
  }, [])
  useEffect(() => {
    document.title = tabTitle
  }, [tabTitle])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const at = e.target as HTMLElement
      if (dialogOpen() || at.closest('input, textarea, select') || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return
      // A button reached with Tab does what it says; after a click, Space still means Done.
      if ((e.key === ' ' || e.key === 'Enter') && at.closest('button, a')?.matches(':focus-visible')) return
      const t = Date.now()
      if (e.key === ' ' || e.key === 'Enter') setPlay((x) => completeStep(x, t))
      else if (e.key === 'l' || e.key === 'L') setPlay((x) => doLater(x, t))
      else if (e.key === 's' || e.key === 'S') setPlay((x) => skipStep(x, t))
      else if (e.key === 'p' || e.key === 'P') setPlay((x) => (x.pausedAt === null ? pause(x, t) : resume(x, t)))
      else if (e.key === 'Escape') onShrink()
      else return
      e.preventDefault()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [setPlay, onShrink])

  if (!cur) return null
  const total = p.results.length + p.queue.length
  const frac = cur.planned_sec ? Math.min(1, stepElapsed(p, now) / 1000 / cur.planned_sec) : 1
  const over = left < 0
  const ahead = aheadBy(p, now)
  const endsAt = new Date(now + remainingPlanned(p, now) * 1000)
  const R = 120
  const C = 2 * Math.PI * R
  const act = (fn: (x: typeof p, t: number) => typeof p) => setPlay((x) => fn(x, Date.now()))
  const jump = (key: string) => {
    act((x, t) => jumpTo(x, key, t))
    body.current?.scrollTo({ top: 0 })
  }

  return (
    <div className="rt-player" role="region" aria-label="Routine player" style={{ ['--rt-color' as string]: color }}>
      <header className="rt-player-head">
        <button type="button" className="icon" onClick={onShrink} title="Shrink (Esc)" aria-label="Shrink player">
          ⌄
        </button>
        <div className="rt-player-title">
          <span>{p.routineEmoji}</span> {p.routineName}
          <span className="muted">
            {' '}
            · Step {p.results.length + 1} of {total}
          </span>
        </div>
        <button
          type="button"
          className="icon"
          title={sound ? 'Sound on' : 'Sound off'}
          aria-label={sound ? 'Turn sound off' : 'Turn sound on'}
          onClick={() => {
            localStorage.setItem(SOUND_KEY, sound ? 'off' : 'on')
            setSound(!sound)
          }}
        >
          {sound ? '🔔' : '🔕'}
        </button>
        <button type="button" className="small" onClick={() => setConfirmStop(true)}>
          End
        </button>
      </header>
      <div className="rt-progress" aria-hidden>
        {[...p.results.map((r) => r.outcome), ...p.queue.map((_, i) => (i === 0 ? 'current' : 'todo'))].map((o, i) => (
          <span key={i} className={o} />
        ))}
      </div>

      <div className="rt-player-body" ref={body}>
        <div className="rt-stage">
          <div className={`rt-ring ${over ? 'over' : ''} ${paused ? 'paused' : ''}`}>
            <svg viewBox="0 0 280 280" aria-hidden>
              <circle cx="140" cy="140" r={R} className="track" />
              <circle cx="140" cy="140" r={R} className="bar" strokeDasharray={C} strokeDashoffset={C * frac} transform="rotate(-90 140 140)" />
            </svg>
            <div className="rt-ring-inner">
              <div className="rt-step-emoji">{cur.emoji || '•'}</div>
              <div className="rt-time" aria-live="off">
                {clock(left)}
              </div>
              <div className="rt-time-label">{paused ? 'Paused' : over ? 'over time' : `of ${shortDuration(cur.planned_sec)}`}</div>
            </div>
          </div>
          <h1 className="rt-step-name">
            {cur.name}
            {cur.postponed && <span className="rt-tag">done later</span>}
          </h1>
          {cur.notes && <p className="rt-step-notes">{cur.notes}</p>}

          <button type="button" className="rt-done" onClick={() => act(completeStep)} title="Done (Space)">
            ✓ Done
          </button>
          <div className="rt-controls">
            <button type="button" onClick={() => act((x, t) => (x.pausedAt === null ? pause(x, t) : resume(x, t)))} title="Pause (P)">
              {paused ? '▶ Resume' : '⏸ Pause'}
            </button>
            <button type="button" onClick={() => setPlay((x) => addTime(x, 60))} title="Add a minute">
              +1 min
            </button>
            <button type="button" onClick={() => act(doLater)} disabled={p.queue.length < 2} title="Do later (L)">
              ↷ Do later
            </button>
            <button type="button" onClick={() => act(skipStep)} title="Skip (S)">
              ⏭ Skip
            </button>
            {p.results.length > 0 && (
              <button type="button" onClick={() => act(backStep)} title="Back to the last step">
                ↩ Back
              </button>
            )}
          </div>
          <div className="rt-pace">
            <span className={ahead >= 0 ? 'good' : 'bad'}>{ahead === 0 ? 'On time' : ahead > 0 ? `${humanDuration(ahead)} ahead` : `${humanDuration(-ahead)} behind`}</span>
            <span className="muted"> · finish around {endsAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span>
          </div>
        </div>

        <aside className="rt-upnext">
          <h2>Up next</h2>
          {p.queue.length < 2 ? <p className="muted small">This is the last step.</p> : <p className="muted small">Press a step to do it now.</p>}
          <ol>
            {p.queue.slice(1).map((s) => (
              <li key={s.key}>
                <button type="button" title={`Do ${s.name} now`} onClick={() => jump(s.key)}>
                  <span className="e">{s.emoji}</span>
                  <span className="n">
                    {s.name}
                    {s.postponed && <span className="rt-tag">later</span>}
                  </span>
                  <span className="d">{shortDuration(Math.max(0, s.planned_sec - s.carried_ms / 1000))}</span>
                </button>
              </li>
            ))}
          </ol>
          {p.results.length > 0 && (
            <>
              <h2>Done</h2>
              <ol className="done">
                {p.results.map((r) => (
                  <li key={r.id} className={r.outcome}>
                    <span className="e">{r.outcome === 'skipped' ? '⏭' : '✓'}</span>
                    <span className="n">{r.name}</span>
                    <span className={`d ${r.outcome === 'done' && r.actual_sec > r.planned_sec ? 'bad' : ''}`}>{r.outcome === 'done' ? shortDuration(r.actual_sec) : 'skipped'}</span>
                  </li>
                ))}
              </ol>
            </>
          )}
          <p className="rt-keys muted small">Space done · L later · S skip · P pause · Esc shrink</p>
        </aside>
      </div>

      {confirmStop && (
        <Dialog title={`End ${p.routineName} now?`} onClose={() => setConfirmStop(false)}>
          <p className="ask-text">
            {p.results.length} of {total} steps done. Saving keeps it in your history as a partial run.
          </p>
          <div className="ask-foot">
            <button type="button" className="danger push-left" onClick={() => onStop(false)}>
              Discard
            </button>
            <button type="button" onClick={() => setConfirmStop(false)}>
              Keep going
            </button>
            <button type="button" className="primary" onClick={() => onStop(true)} disabled={!p.results.length}>
              Save and end
            </button>
          </div>
        </Dialog>
      )}
    </div>
  )
}

function MiniPlayer({ onExpand }: { onExpand(): void }) {
  const { play, setPlay, data } = useRoutines()
  const now = useNow(500)
  const p = play!
  const cur = p.queue[0]
  const left = stepRemaining(p, now)
  const routine = data.routines.find((r) => r.id === p.routineId)
  return (
    <div className="rt-mini" style={{ ['--rt-color' as string]: colorOf(routine?.color ?? 'green') }}>
      <button type="button" className="rt-mini-main" onClick={onExpand} title="Open player">
        <span className="e">{cur.emoji || p.routineEmoji}</span>
        <span className="n">
          <strong>{cur.name}</strong>
          <span className="muted small">
            {p.routineName} · step {p.results.length + 1} of {p.results.length + p.queue.length}
          </span>
        </span>
        <span className={`t ${left < 0 ? 'bad' : ''}`}>{p.pausedAt !== null ? '⏸ ' : ''}{clock(left)}</span>
      </button>
      <button type="button" className="primary small" onClick={() => setPlay((x) => completeStep(x, Date.now()))}>
        ✓ Done
      </button>
    </div>
  )
}

function Summary({ run, onClose }: { run: Run; onClose(): void }) {
  const diff = run.planned_sec - run.actual_sec
  const wall = Math.round((Date.parse(run.finished_at) - Date.parse(run.started_at)) / 1000)
  const done = run.status === 'done'
  return (
    <Dialog title={done ? `🎉 ${run.routine_name} done!` : `${run.routine_emoji || '👍'} ${run.routine_name} saved`} label="Routine finished" className="rt-summary" onClose={onClose}>
      <div className="rt-summary-stats">
        <div>
          <strong>
            {run.steps_done}/{run.steps_total}
          </strong>
          <span>steps</span>
        </div>
        <div>
          <strong>{humanDuration(run.actual_sec)}</strong>
          <span>on steps</span>
        </div>
        <div>
          <strong className={diff >= 0 ? 'good' : 'bad'}>{diff === 0 ? 'On time' : humanDuration(Math.abs(diff))}</strong>
          <span>{diff === 0 ? 'vs plan' : diff > 0 ? 'under plan' : 'over plan'}</span>
        </div>
      </div>
      <p className="muted small">
        Planned {humanDuration(run.planned_sec)}, start to finish {humanDuration(wall)}
        {run.steps_skipped ? `, ${run.steps_skipped} skipped` : ''}.
      </p>
      <button type="button" className="primary" onClick={onClose} autoFocus>
        Close
      </button>
    </Dialog>
  )
}
