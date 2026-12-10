import { useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ColorPicker, DaysPicker, EmojiButton, InlineText, colorOf } from '../components/bits'
import { completionRate, finishTime, runsFor, streaks, totalSec } from '../lib/derive'
import type { Step } from '../lib/model'
import { useRoutines } from '../lib/store'
import { STEP_LIBRARY } from '../lib/templates'
import { describeDays, formatTime, humanDuration, parseDuration, shortDuration } from '../lib/time'

export function RoutinePage() {
  const { id } = useParams()
  const { data, today, stepsOf, updateRoutine, deleteRoutine, duplicateRoutine, startRoutine, nameOf, play } = useRoutines()
  const navigate = useNavigate()
  const [settings, setSettings] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const r = data.routines.find((x) => x.id === id)
  if (!r)
    return (
      <div className="rt-page">
        <p className="muted">This routine was deleted. </p>
        <Link to="/routines">Back to today</Link>
      </div>
    )
  const steps = stepsOf(r.id)
  const total = totalSec(steps)
  const fin = finishTime(r, steps)
  const runs = runsFor(data.runs, data.me)
  const st = streaks(runs, r, today)
  const rate = completionRate(runs, r, today)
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
            <span>{nameOf(r.owner)}</span>
            {r.archived && <span className="rt-tag">Archived</span>}
          </div>
        </div>
        <button type="button" className="primary rt-start" onClick={() => startRoutine(r.id)} disabled={!steps.length || !!play}>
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
        <button type="button" className="small" onClick={() => updateRoutine(r.id, { archived: !r.archived })}>
          {r.archived ? 'Unarchive' : 'Archive'}
        </button>
        <button type="button" className="small danger" onClick={() => setConfirmDelete(true)}>
          Delete
        </button>
      </div>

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
            <label className="rt-check">
              <input type="checkbox" checked={r.remind} onChange={(e) => updateRoutine(r.id, { remind: e.target.checked })} disabled={!r.start_time} />
              Remind me at the start time
            </label>
          </div>
          <div className="rt-field-row">
            <label className="rt-field">
              <span>For</span>
              <select value={r.owner ?? ''} onChange={(e) => updateRoutine(r.id, { owner: e.target.value || null })}>
                <option value="">Everyone</option>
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
          {steps.length} steps · about {humanDuration(total)}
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
          <strong>{rate.scheduled ? `${Math.round((rate.done / rate.scheduled) * 100)}%` : '—'}</strong>
          <span className="muted small">last 30 days</span>
        </div>
      </div>
      {recent.length > 0 && (
        <>
          <h2 className="rt-sub">
            Recent <Link to={`/routines/stats?routine=${r.id}`} className="small">See all stats</Link>
          </h2>
          <ul className="plain-list">
            {recent.map((x) => (
              <li key={x.id}>
                <span>{x.status === 'done' ? '✓' : '◐'}</span>
                <span>{new Date(x.started_at).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span>
                <span className="muted">
                  {x.steps_done}/{x.steps_total} steps · {humanDuration(x.actual_sec)} (planned {humanDuration(x.planned_sec)})
                </span>
                <span className="muted small push">{nameOf(x.run_by)}</span>
              </li>
            ))}
          </ul>
        </>
      )}

      {confirmDelete && (
        <div className="dialog-backdrop" onClick={() => setConfirmDelete(false)}>
          <div className="dialog rt-confirm" role="dialog" aria-label="Delete routine" onClick={(e) => e.stopPropagation()}>
            <h2>Delete {r.name}?</h2>
            <p className="muted">Its steps are deleted too. Past runs stay in your stats. To hide it without deleting, archive it instead.</p>
            <div className="rt-confirm-actions">
              <button type="button" onClick={() => setConfirmDelete(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="danger"
                onClick={() => {
                  deleteRoutine(r.id)
                  navigate('/routines')
                }}
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function StepList({ routineId, steps }: { routineId: string; steps: Step[] }) {
  const { moveStep } = useRoutines()
  const [drag, setDrag] = useState<string | null>(null)
  const [over, setOver] = useState<{ id: string; below: boolean } | null>(null)
  if (!steps.length) return <p className="muted rt-nosteps">No steps yet. Add the first one below.</p>
  return (
    <ol className="rt-steps" key={routineId}>
      {steps.map((s, i) => (
        <StepRow
          key={s.id}
          step={s}
          index={i}
          dragging={drag === s.id}
          dropAbove={over?.id === s.id && !over.below}
          dropBelow={over?.id === s.id && over.below}
          onDragStart={() => setDrag(s.id)}
          onDragEnd={() => {
            setDrag(null)
            setOver(null)
          }}
          onDragOver={(e) => {
            if (!drag || drag === s.id) return
            e.preventDefault()
            const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
            setOver({ id: s.id, below: e.clientY > rect.top + rect.height / 2 })
          }}
          onDrop={() => {
            if (drag && over) {
              const without = steps.filter((x) => x.id !== drag)
              const at = without.findIndex((x) => x.id === over.id)
              moveStep(drag, over.below ? at + 1 : at)
            }
            setDrag(null)
            setOver(null)
          }}
          onMove={(dir) => moveStep(s.id, i + dir)}
          last={i === steps.length - 1}
        />
      ))}
    </ol>
  )
}

function StepRow({
  step: s,
  index,
  last,
  dragging,
  dropAbove,
  dropBelow,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDrop,
  onMove,
}: {
  step: Step
  index: number
  last: boolean
  dragging: boolean
  dropAbove: boolean
  dropBelow: boolean
  onDragStart(): void
  onDragEnd(): void
  onDragOver(e: React.DragEvent): void
  onDrop(): void
  onMove(dir: number): void
}) {
  const { updateStep, deleteStep, startRoutine, data, play } = useRoutines()
  const [notes, setNotes] = useState(false)
  const [dur, setDur] = useState<string | null>(null)
  const stat = data.stepStats.find((x) => x.step_id === s.id)
  const saveDur = () => {
    if (dur === null) return
    const v = parseDuration(dur)
    if (v !== null && v !== s.duration_sec) updateStep(s.id, { duration_sec: Math.min(86400, v) })
    setDur(null)
  }
  return (
    <li
      className={`rt-step ${dragging ? 'dragging' : ''} ${dropAbove ? 'drop-above' : ''} ${dropBelow ? 'drop-below' : ''}`}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      <div className="rt-step-line">
        <span className="rt-handle" draggable onDragStart={onDragStart} onDragEnd={onDragEnd} title="Drag to reorder" aria-hidden>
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
          <button type="button" className="icon" title="Notes" aria-label="Notes" onClick={() => setNotes(!notes)}>
            {s.notes ? '📝' : '✎'}
          </button>
          <button type="button" className="icon" title="Move up" aria-label="Move up" disabled={index === 0} onClick={() => onMove(-1)}>
            ↑
          </button>
          <button type="button" className="icon" title="Move down" aria-label="Move down" disabled={last} onClick={() => onMove(1)}>
            ↓
          </button>
          <button type="button" className="icon" title="Play just this step" aria-label="Play just this step" disabled={!!play} onClick={() => startRoutine(s.routine_id, s.id)}>
            ▶
          </button>
          <button type="button" className="icon" title="Delete step" aria-label="Delete step" onClick={() => deleteStep(s.id)}>
            ×
          </button>
        </span>
      </div>
      {(notes || s.notes) && (
        <textarea
          className="rt-notes"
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
