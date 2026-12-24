import { useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { draggingId, hasMouse, setDragging, useDropTarget, useTouchDrag, type DropTarget } from '../../../core/drag'
import { DateInput } from '../../../core/DateInput'
import { useConfirm } from '../../../core/feedback'
import { NotFound } from '../../../core/NotFound'
import { Popover } from '../../../core/Popover'
import { BreakDialog } from '../components/BreakDialog'
import { ColorPicker, DaysPicker, EmojiButton, InlineText, colorOf } from '../components/bits'
import { RunList } from '../components/Runs'
import { breakNow, breaksOf, completionRate, daysOff, doneDates, finishTime, runsFor, stepCount, streaks, totalSec } from '../lib/derive'
import type { Routine, Step } from '../lib/model'
import { useRoutines } from '../lib/store'
import { STEP_LIBRARY } from '../lib/templates'
import { addDays, describeDays, formatTime, humanDuration, parseDuration, shortDay, shortDuration } from '../lib/time'

/** In the "For" list: everyone's, and done as soon as one of us did it. */
const EITHER = 'either'

export function RoutinePage() {
  const { id } = useParams()
  const { data, today, stepsOf, updateRoutine, deleteRoutine, restoreRoutine, duplicateRoutine, startRoutine, nameOf, mine } = useRoutines()
  const navigate = useNavigate()
  const confirm = useConfirm()
  const [settings, setSettings] = useState(false)
  const [breaking, setBreaking] = useState(false)
  const r = data.routines.find((x) => x.id === id)
  if (!r) {
    const gone = data.deleted.find((d) => d.id === id)
    if (!gone) return <NotFound what="routine" to="/routines/all" back="See all routines" />
    return (
      <div className="rt-page">
        <h1>
          {gone.emoji} {gone.name}
        </h1>
        <p className="muted">This routine was deleted.</p>
        <button type="button" className="primary" onClick={() => restoreRoutine(gone.id)}>
          Bring back
        </button>
      </div>
    )
  }
  const askDelete = async () => {
    const text = 'Its steps go with it. What you did stays in your stats. To only put it away, use Archive.'
    if (!(await confirm({ title: `Delete ${r.name}?`, text, confirm: 'Delete', danger: true }))) return
    deleteRoutine(r.id)
    navigate('/routines')
  }
  const steps = stepsOf(r.id)
  const total = totalSec(steps)
  const fin = finishTime(r, steps)
  // A routine that belongs to someone shows how it's going for them.
  const who = r.owner ?? data.me
  const runs = runsFor(data.runs, who, data.routines)
  const off = daysOff(breaksOf(data.breaks, r, who))
  const st = streaks(runs, r, today, off)
  const rate = completionRate(runs, r, addDays(today, -29), today, today, off)
  const recent = data.runs.filter((x) => x.routine_id === r.id).slice(0, 5)
  const schedule = describeDays(r.days_mask)

  return (
    <div className="rt-page" style={{ ['--rt-color' as string]: colorOf(r.color) }}>
      <div className="rt-routine-head">
        <EmojiButton size="lg" value={r.emoji} onChange={(emoji) => updateRoutine(r.id, { emoji })} label="Change routine icon" />
        <div className="rt-routine-title">
          <InlineText className="h1" label="Routine name" value={r.name} onSave={(name) => name && updateRoutine(r.id, { name })} />
          <div className="muted small rt-meta">
            {r.cue && <span>{r.cue}</span>}
            <span>{schedule || 'Not scheduled'}</span>
            {r.start_time && (
              <span>
                {formatTime(r.start_time)}
                {fin && steps.length > 0 && <> – {formatTime(fin)}</>}
              </span>
            )}
            <span>
              {nameOf(r.owner)}
              {!r.owner && r.either && ', one is enough'}
            </span>
            {r.archived && <span className="rt-tag">Archived</span>}
          </div>
        </div>
        <button type="button" className="primary rt-start" onClick={() => startRoutine(r.id)} disabled={!steps.length}>
          ▶ Start
        </button>
      </div>

      <div className="rt-toolbar">
        <button type="button" className={`small ${settings ? 'on' : ''}`} onClick={() => setSettings(!settings)}>
          ⚙ Schedule and settings
        </button>
        <button
          type="button"
          className="small"
          onClick={() => {
            const c = duplicateRoutine(r.id)
            if (c) navigate(`/routines/r/${c.id}`)
          }}
        >
          Duplicate
        </button>
        {mine(r) && <MarkDone r={r} />}
        {mine(r) && (
          <button type="button" className="small" onClick={() => setBreaking(true)}>
            Take a break
          </button>
        )}
        <button type="button" className="small" onClick={() => updateRoutine(r.id, { archived: !r.archived })}>
          {r.archived ? 'Unarchive' : 'Archive'}
        </button>
        <button type="button" className="small danger" onClick={() => void askDelete()}>
          Delete
        </button>
      </div>

      <Breaks r={r} />
      {breaking && <BreakDialog routine={r} onClose={() => setBreaking(false)} />}

      {settings && (
        <div className="card rt-settings">
          <label className="rt-field">
            <span>When does it start?</span>
            <input
              placeholder="e.g. After waking up"
              defaultValue={r.cue}
              key={`cue-${r.cue}`}
              onBlur={(e) => e.target.value.trim() !== r.cue && updateRoutine(r.id, { cue: e.target.value.trim() })}
            />
          </label>
          <div className="rt-field">
            <span>Days</span>
            <DaysPicker value={r.days_mask} onChange={(days_mask) => updateRoutine(r.id, { days_mask })} />
          </div>
          <div className="rt-field-row">
            <label className="rt-field">
              <span>Start time</span>
              <input type="time" value={r.start_time ?? ''} onChange={(e) => updateRoutine(r.id, { start_time: e.target.value || null })} />
            </label>
            <label className="rt-field">
              <span>Reminder</span>
              <select
                value={r.remind ? r.remind_before : ''}
                disabled={!r.start_time}
                onChange={(e) => updateRoutine(r.id, e.target.value === '' ? { remind: false } : { remind: true, remind_before: Number(e.target.value) })}
              >
                <option value="">No reminder</option>
                {[...new Set([0, 5, 10, 15, 30, 60, r.remind_before])]
                  .sort((a, b) => a - b)
                  .map((m) => (
                    <option key={m} value={m}>
                      {m ? `${humanDuration(m * 60)} before` : 'At the start time'}
                    </option>
                  ))}
              </select>
            </label>
          </div>
          <label className="rt-check">
            <input type="checkbox" checked={r.auto_next} onChange={(e) => updateRoutine(r.id, { auto_next: e.target.checked })} />
            <span>
              Start the next step by itself when a step's time is up <span className="muted small">(otherwise it waits for ✓ Done)</span>
            </span>
          </label>
          <div className="rt-field-row">
            <label className="rt-field">
              <span>For</span>
              <select
                value={r.owner ?? (r.either ? EITHER : '')}
                onChange={(e) => updateRoutine(r.id, { owner: e.target.value === EITHER ? null : e.target.value || null, either: e.target.value === EITHER })}
              >
                <option value="">Everyone, each their own</option>
                <option value={EITHER}>Everyone, one of us is enough</option>
                {data.people.map((p) => (
                  <option key={p.email} value={p.email}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="rt-field">
              <span>Color</span>
              <ColorPicker value={r.color} onChange={(color) => updateRoutine(r.id, { color })} />
            </div>
          </div>
        </div>
      )}

      <div className="rt-steps-head">
        <h2>Steps</h2>
        <span className="muted small">
          {stepCount(steps.length)} · about {humanDuration(total)}
        </span>
      </div>
      <StepList routineId={r.id} steps={steps} />
      <AddStep routineId={r.id} />

      <div className="rt-routine-stats">
        <div className="card">
          <strong>🔥 {st.current}</strong>
          <span className="muted small">current streak</span>
        </div>
        <div className="card">
          <strong>{st.best}</strong>
          <span className="muted small">best streak</span>
        </div>
        <div className="card">
          <strong>{rate.scheduled ? `${Math.round((rate.done / rate.scheduled) * 100)}%` : `${rate.done}×`}</strong>
          <span className="muted small">{rate.scheduled ? 'of its days, last 30 days' : 'done, last 30 days'}</span>
        </div>
      </div>
      {recent.length > 0 && (
        <>
          <h2 className="rt-sub">
            Recent <Link to={`/routines/stats?routine=${r.id}`} className="small">See all stats</Link>
          </h2>
          <RunList runs={recent} named={false} />
        </>
      )}
    </div>
  )
}

/** Did it without the app, today or on an earlier day. */
function MarkDone({ r }: { r: Routine }) {
  const { data, today, markDone } = useRoutines()
  const [day, setDay] = useState('')
  const done = doneDates(runsFor(data.runs, data.me, data.routines), r.id)
  return (
    <Popover button="Mark as done" className="small">
      {(close) => {
        const mark = (date: string) => {
          close()
          setDay('')
          markDone(r.id, date)
        }
        const choice = (label: string, date: string) => (
          <button type="button" disabled={done.has(date)} onClick={() => mark(date)}>
            {label}
            {done.has(date) && <span className="muted small">already done</span>}
          </button>
        )
        return (
          <div className="menu">
            {choice('Today', today)}
            {choice('Yesterday', addDays(today, -1))}
            <form
              className="rt-mark-day"
              onSubmit={(e) => {
                e.preventDefault()
                mark(day)
              }}
            >
              <DateInput aria-label="Another day" value={day} max={today} required onChange={setDay} />
              <button type="submit" className="small" disabled={!day || day > today || done.has(day)}>
                Mark
              </button>
            </form>
          </div>
        )
      }}
    </Popover>
  )
}

/** The break going on now, and days off still to come. */
function Breaks({ r }: { r: Routine }) {
  const { data, today, mine, nameOf, endBreak, cancelBreak } = useRoutines()
  const list = breaksOf(data.breaks, r, r.owner ?? data.me).filter((b) => b.to_date >= today)
  // Several can overlap: the one that lasts longest says it all.
  const longest = breakNow(data.breaks, r, r.owner ?? data.me, today)
  const planned = list.filter((b) => b.from_date > today && !(longest && b.to_date <= longest.to_date))
  const coming = [...(longest ? [longest] : []), ...planned.sort((a, b) => a.from_date.localeCompare(b.from_date))]
  return coming.map((b) => {
    const now = b === longest
    const oneDay = b.from_date === b.to_date
    const text = !now
      ? `Day${oneDay ? '' : 's'} off planned: ${shortDay(b.from_date)}${oneDay ? '' : ` to ${shortDay(b.to_date)}`}.`
      : oneDay
        ? 'Skipped today.'
        : `On a break until ${shortDay(b.to_date)}.`
    return (
      <div key={b.id} className="notice">
        <span>
          🌴 {!mine(r) && `${nameOf(r.owner)}: `}
          {text}
        </span>
        {mine(r) && (
          <button type="button" className="small" onClick={() => (now ? endBreak([r.id]) : cancelBreak(b.id))}>
            {!now ? 'Call it off' : oneDay ? 'Do it today after all' : 'End the break'}
          </button>
        )}
      </div>
    )
  })
}

function StepList({ routineId, steps }: { routineId: string; steps: Step[] }) {
  if (!steps.length) return <p className="muted rt-nosteps">No steps yet. Add the first one below.</p>
  return (
    <ol className="rt-steps" key={routineId}>
      {steps.map((s, i) => (
        <StepRow key={s.id} step={s} index={i} steps={steps} />
      ))}
    </ol>
  )
}

function StepRow({ step: s, index, steps }: { step: Step; index: number; steps: Step[] }) {
  const { updateStep, deleteStep, moveStep, startRoutine, data } = useRoutines()
  const [notes, setNotes] = useState(false)
  const [dur, setDur] = useState<string | null>(null)
  const [drop, setDrop] = useState<'above' | 'below' | null>(null)
  const row = useRef<HTMLLIElement>(null)
  const stat = data.stepStats.find((x) => x.step_id === s.id)
  const last = index === steps.length - 1
  const saveDur = () => {
    if (dur === null) return
    const v = parseDuration(dur)
    if (v !== null && v !== s.duration_sec) updateStep(s.id, { duration_sec: Math.min(86400, v) })
    setDur(null)
  }
  const target: DropTarget = {
    hover(y) {
      const id = draggingId()
      const box = row.current?.getBoundingClientRect()
      if (!id || id === s.id || !box || !steps.some((x) => x.id === id)) return false
      setDrop(y > box.top + box.height / 2 ? 'below' : 'above')
      return true
    },
    leave: () => setDrop(null),
    drop(id) {
      const at = steps.filter((x) => x.id !== id).findIndex((x) => x.id === s.id)
      moveStep(id, drop === 'below' ? at + 1 : at)
      setDrop(null)
    },
  }
  useDropTarget(row, target)
  useTouchDrag(row, s.id, `${s.emoji} ${s.name}`, true, 'input, textarea, .rt-emoji-btn, .rt-step-actions, .pop-wrap')
  // The same actions are icons on a computer and a menu on a phone.
  const actions = [
    { label: s.notes ? 'Edit notes' : 'Add notes', icon: s.notes ? '📝' : '✎', off: false, run: () => setNotes(!notes) },
    { label: 'Move up', icon: '↑', off: index === 0, run: () => moveStep(s.id, index - 1) },
    { label: 'Move down', icon: '↓', off: last, run: () => moveStep(s.id, index + 1) },
    { label: 'Play just this step', icon: '▶', off: false, run: () => startRoutine(s.routine_id, s.id) },
    { label: 'Delete step', icon: '×', off: false, run: () => deleteStep(s.id) },
  ]
  return (
    <li
      ref={row}
      className={`rt-step ${drop ? `drop-${drop}` : ''}`}
      onDragOver={(e) => target.hover(e.clientY) && e.preventDefault()}
      onDragLeave={target.leave}
      onDrop={(e) => {
        const id = draggingId()
        if (!id || !drop) return
        e.preventDefault()
        target.drop(id)
      }}
    >
      <div className="rt-step-line">
        <span
          className="drag-handle"
          draggable={hasMouse()}
          onDragStart={(e) => {
            setDragging(s.id)
            e.dataTransfer.effectAllowed = 'move'
            e.dataTransfer.setData('text/plain', s.name)
            if (row.current) e.dataTransfer.setDragImage(row.current, 10, 10)
          }}
          onDragEnd={() => setDragging(null)}
          title="Drag to reorder"
          aria-hidden
        >
          ⋮⋮
        </span>
        <span className="rt-step-num">{index + 1}</span>
        <EmojiButton size="sm" value={s.emoji} onChange={(emoji) => updateStep(s.id, { emoji })} label="Change step icon" />
        <InlineText className="rt-step-title" label="Step name" value={s.name} onSave={(name) => name && updateStep(s.id, { name })} />
        {stat?.avg_sec != null && stat.times >= 2 && (
          <span
            className={`rt-avg ${stat.avg_sec > s.duration_sec * 1.15 ? 'bad' : stat.avg_sec < s.duration_sec * 0.85 ? 'good' : ''}`}
            title={`Took ${shortDuration(stat.avg_sec)} on average over the last ${stat.times} runs${stat.skipped ? `, skipped ${stat.skipped} times` : ''}`}
          >
            avg {shortDuration(stat.avg_sec)}
          </span>
        )}
        <input
          className="rt-dur"
          aria-label="Length"
          title="Length: e.g. 5, 90s, 1:30, 1h 10m"
          value={dur ?? shortDuration(s.duration_sec)}
          onFocus={(e) => {
            setDur(shortDuration(s.duration_sec))
            e.target.select()
          }}
          onChange={(e) => setDur(e.target.value)}
          onBlur={saveDur}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
            if (e.key === 'Escape') setDur(null)
          }}
        />
        <span className="rt-step-actions">
          {actions.map((a) => (
            <button key={a.icon} type="button" className="icon" title={a.label} aria-label={a.label} disabled={a.off} onClick={a.run}>
              {a.icon}
            </button>
          ))}
        </span>
        <span className="rt-step-more">
          <Popover button="⋯" className="icon" title="More" align="right">
            {(close) => (
              <div className="menu">
                {actions.map((a) => (
                  <button
                    key={a.icon}
                    type="button"
                    className={a.icon === '×' ? 'danger' : ''}
                    disabled={a.off}
                    onClick={() => {
                      close()
                      a.run()
                    }}
                  >
                    {a.label}
                  </button>
                ))}
              </div>
            )}
          </Popover>
        </span>
      </div>
      {(notes || s.notes) && (
        <textarea
          className="rt-notes"
          aria-label={`Notes for ${s.name}`}
          placeholder="Notes shown while doing this step"
          defaultValue={s.notes}
          key={`n-${s.notes}`}
          autoFocus={notes && !s.notes}
          rows={Math.min(4, Math.max(1, s.notes.split('\n').length))}
          onBlur={(e) => {
            if (e.target.value !== s.notes) updateStep(s.id, { notes: e.target.value })
            setNotes(false)
          }}
        />
      )}
    </li>
  )
}

function AddStep({ routineId }: { routineId: string }) {
  const { addStep, stepsOf } = useRoutines()
  const [name, setName] = useState('')
  const [emoji, setEmoji] = useState('')
  const [dur, setDur] = useState('5')
  const [focus, setFocus] = useState(false)
  const nameRef = useRef<HTMLInputElement>(null)
  const existing = new Set(stepsOf(routineId).map((s) => s.name.toLowerCase()))
  const suggestions = useMemo(() => {
    const q = name.trim().toLowerCase()
    return STEP_LIBRARY.filter((s) => !existing.has(s.name.toLowerCase()) && (!q || s.name.toLowerCase().includes(q))).slice(0, q ? 6 : 10)
  }, [name, existing.size]) // eslint-disable-line react-hooks/exhaustive-deps
  const sec = parseDuration(dur)
  const add = (n: string, e: string, s: number) => {
    if (!n.trim()) return
    addStep(routineId, { name: n.trim(), emoji: e, duration_sec: Math.min(86400, s) })
    setName('')
    setEmoji('')
    nameRef.current?.focus()
  }
  return (
    <div className="rt-add">
      <form
        className="rt-add-form"
        onSubmit={(e) => {
          e.preventDefault()
          if (sec !== null) add(name, emoji, sec)
        }}
      >
        <EmojiButton size="sm" value={emoji} onChange={setEmoji} label="Step icon" />
        <input
          ref={nameRef}
          className="rt-add-name"
          placeholder="Add a step, e.g. Stretch"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onFocus={() => setFocus(true)}
          onBlur={() => setTimeout(() => setFocus(false), 150)}
          aria-label="New step name"
        />
        <input className={`rt-dur ${sec === null ? 'invalid' : ''}`} value={dur} onChange={(e) => setDur(e.target.value)} aria-label="Length" title="Minutes, or e.g. 90s, 1:30" />
        <button type="submit" className="primary small" disabled={!name.trim() || sec === null}>
          Add
        </button>
      </form>
      {focus && suggestions.length > 0 && (
        <div className="rt-suggest">
          <span className="muted small">Suggestions</span>
          {suggestions.map((s) => (
            <button key={s.name} type="button" className="rt-chip" onMouseDown={(e) => e.preventDefault()} onClick={() => add(s.name, s.emoji, s.min * 60)}>
              {s.emoji} {s.name} <span className="muted">{s.min}m</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
