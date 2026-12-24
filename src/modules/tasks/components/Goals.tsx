import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../../../core/server'
import { addDays, MONTH_NAMES, todayLocal, WEEKDAY_NAMES, weekday } from '../lib/dates'
import { progress, type Done, type Span } from '../lib/goals'
import { colorHex, COMPLETED_PAGE } from '../lib/model'
import { useTasks } from '../lib/store'

/** Everything you finished in the last year or so: what Completed has already, and before that from the server. */
function useDone(): Done[] {
  const { data } = useTasks()
  const { completions, me } = data
  const [older, setOlder] = useState<Done[]>([])
  const more = completions.length >= COMPLETED_PAGE
  useEffect(() => {
    if (!more) return
    let gone = false
    api<{ done: Done[] }>('GET', '/tasks/productivity').then(
      (r) => !gone && setOlder(r.done),
      () => {}, // no connection: what's here is right, only streaks may be short
    )
    return () => {
      gone = true
    }
  }, [more])
  return useMemo(() => {
    const from = more ? completions[completions.length - 1].completed_at : ''
    return [...older.filter(([at]) => at < from), ...completions.filter((c) => c.completed_by === me).map((c): Done => [c.completed_at, c.project_id, 1])]
  }, [completions, me, more, older])
}

const longDay = (d: string) => `${WEEKDAY_NAMES[weekday(d)]}, ${shortDay(d)}`
const shortDay = (d: string) => `${MONTH_NAMES[+d.slice(5, 7) - 1]} ${+d.slice(8)}`

/** Your goals for today and this week, your streaks, and what you finished lately. */
export function Goals() {
  const { data, today, edit } = useTasks()
  const { settings } = data
  const done = useDone()
  const p = useMemo(() => progress(done, settings, today), [done, settings, today])

  // The projects, most done first; what doesn't fit in a handful of colors is "Other", and so are deleted ones.
  const totals = new Map<string | null, number>()
  for (const s of [...p.days, ...p.weeks]) for (const [id, n] of s.parts) totals.set(id, (totals.get(id) ?? 0) + n)
  const known = [...totals]
    .sort((a, b) => b[1] - a[1])
    .flatMap(([id]): Kind[] => {
      const project = data.projects.find((x) => x.id === id)
      return id === null ? [{ id, name: 'Inbox', color: 'var(--inbox)' }] : project ? [{ id, name: project.name, color: colorHex(project.color) }] : []
    })
  const kinds = known.slice(0, 6)
  if ([...totals.keys()].some((id) => !kinds.some((k) => k.id === id))) kinds.push({ id: 'other', name: 'Other', color: 'var(--other)' })

  /** With nothing finished lately there's nothing to draw. */
  const drawn = p.weeks.some((w) => w.n > 0)

  return (
    <section className="goals card" aria-label="Goals">
      <div className="goal-cols">
        <div>
          <Meter title="Today" n={p.today} goal={settings.daily_goal} streak={p.dayStreak} unit="day" />
          {drawn && (
            <Bars
              title="Last 7 days"
              spans={p.days}
              goal={settings.daily_goal}
              kinds={kinds}
              name={(d) => (d === today ? ['Today', `Today, ${shortDay(d)}`] : [WEEKDAY_NAMES[weekday(d)].slice(0, 3), longDay(d)])}
            />
          )}
        </div>
        <div>
          <Meter title="This week" n={p.week} goal={settings.weekly_goal} streak={p.weekStreak} unit="week" />
          {drawn && (
            <Bars
              title="Last 4 weeks"
              spans={p.weeks}
              goal={settings.weekly_goal}
              kinds={kinds}
              name={(d, last) => (last ? ['This week', 'This week'] : [shortDay(d), `${shortDay(d)} to ${shortDay(addDays(d, 6))}`])}
            />
          )}
        </div>
      </div>
      <footer>
        {kinds.length > 1 && (
          <ul className="goal-legend" aria-label="Projects">
            {kinds.map((k) => (
              <li key={k.id}>
                <span className="dot" style={{ background: k.color }} aria-hidden /> {k.name}
              </li>
            ))}
          </ul>
        )}
        <button type="button" className="link small" onClick={() => edit({ kind: 'settings' })}>
          Goals and reminders
        </button>
      </footer>
    </section>
  )
}

interface Kind {
  id: string | null
  name: string
  color: string
}

function Meter({ title, n, goal, streak, unit }: { title: string; n: number; goal: number; streak: { now: number; best: number }; unit: 'day' | 'week' }) {
  const many = (x: number) => `${x} ${unit}${x === 1 ? '' : 's'}`
  return (
    <>
      <div className="goal-head">
        <h2>{title}</h2>
        <span>{goal ? `${n} of ${goal}${n >= goal ? ' ✓' : ''}` : `${n} done`}</span>
      </div>
      {goal > 0 && (
        <>
          <div className="goal-meter" role="progressbar" aria-label={`${title}: ${n} of ${goal}`} aria-valuemin={0} aria-valuemax={goal} aria-valuenow={Math.min(n, goal)}>
            <span style={{ width: `${Math.min(1, n / goal) * 100}%` }} />
          </div>
          <p className="muted small">
            {streak.now ? `🔥 ${many(streak.now)} in a row` : 'No streak yet'}
            {streak.best > streak.now && ` · longest ${many(streak.best)}`}
          </p>
        </>
      )}
    </>
  )
}

/** A bar for each day or week, stacked by project, with a line at the goal. */
function Bars({ title, spans, goal, kinds, name }: { title: string; spans: Span[]; goal: number; kinds: Kind[]; name(from: string, last: boolean): [short: string, long: string] }) {
  const top = Math.max(1, goal * 1.25, ...spans.map((s) => s.n))
  return (
    <figure className="goal-chart">
      <figcaption className="small muted">{title}</figcaption>
      <div className="goal-bars" role="list" aria-label={title}>
        {goal > 0 && (
          <span className="goal-line" style={{ ['--at' as string]: goal / top }} aria-hidden>
            <span>Goal {goal}</span>
          </span>
        )}
        {spans.map((s, i) => {
          const [short, long] = name(s.from, i === spans.length - 1)
          const parts = kinds
            .map((k) => ({ ...k, n: s.parts.filter(([id]) => (kinds.some((x) => x.id === id) ? id === k.id : k.id === 'other')).reduce((a, [, n]) => a + n, 0) }))
            .filter((k) => k.n)
          return (
            <div key={s.from} className="goal-bar" role="listitem" tabIndex={0} aria-label={`${long}: ${s.n} done${parts.length ? ` (${parts.map((k) => `${k.name} ${k.n}`).join(', ')})` : ''}`}>
              <span className="goal-stack">
                {parts.map((k) => (
                  <span key={k.id} style={{ height: `${(k.n / top) * 100}%`, background: k.color }} />
                ))}
              </span>
              <span className="goal-name">{short}</span>
              <span className={`goal-tip ${i > spans.length / 2 ? 'left' : ''}`} aria-hidden>
                <strong>{s.n} done</strong> {long}
                {parts.map((k) => (
                  <span key={k.id}>
                    <span className="dot" style={{ background: k.color }} /> {k.n} {k.name}
                  </span>
                ))}
              </span>
            </div>
          )
        })}
      </div>
    </figure>
  )
}

/** Today's goal at the top of Today: a ring that fills up, leading to Completed. */
export function GoalRing() {
  const { data, today } = useTasks()
  const goal = data.settings.daily_goal
  if (!goal) return null
  const n = data.completions.filter((c) => c.completed_by === data.me && todayLocal(new Date(c.completed_at)) === today).length
  const said = `Your goal for today: ${n} of ${goal} done`
  return (
    <Link to="/tasks/completed" className={`goal-ring ${n >= goal ? 'reached' : ''}`} title={said} aria-label={said}>
      <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden>
        <circle cx="10" cy="10" r="8" className="track" />
        {n > 0 && <circle cx="10" cy="10" r="8" pathLength={1} strokeDasharray={`${Math.min(1, n / goal)} 1`} />}
      </svg>
      {n}/{goal}
    </Link>
  )
}
