import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { EmojiButton, colorOf } from '../components/bits'
import { byTime, totalSec } from '../lib/derive'
import { useRoutines } from '../lib/store'
import { TEMPLATES } from '../lib/templates'
import { describeDays, formatTime, humanDuration } from '../lib/time'

export function NewRoutinePage() {
  const { addRoutine, data } = useRoutines()
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [emoji, setEmoji] = useState('⭐')
  const forMe = data.me && data.people.length > 1 ? data.me : null
  return (
    <div className="rt-page">
      <div className="rt-head">
        <h1>New routine</h1>
      </div>
      <form
        className="card rt-new-blank"
        onSubmit={(e) => {
          e.preventDefault()
          if (!name.trim()) return
          const r = addRoutine({ name: name.trim(), emoji, owner: forMe })
          navigate(`/routines/r/${r.id}`)
        }}
      >
        <EmojiButton size="md" value={emoji} onChange={setEmoji} />
        <input autoFocus placeholder="Name it, e.g. After-school routine" value={name} onChange={(e) => setName(e.target.value)} aria-label="Routine name" />
        <button type="submit" className="primary" disabled={!name.trim()}>
          Create
        </button>
      </form>
      <h2 className="rt-sub">Or start from a template</h2>
      <div className="rt-templates">
        {TEMPLATES.map((t) => {
          const total = t.steps.reduce((a, s) => a + s.min * 60, 0)
          return (
            <button
              key={t.key}
              type="button"
              className="rt-template"
              style={{ ['--rt-color' as string]: colorOf(t.color) }}
              onClick={() => {
                const r = addRoutine(
                  { name: t.name, emoji: t.emoji, color: t.color, cue: t.cue, start_time: t.start_time, days_mask: t.days_mask, owner: forMe },
                  t.steps.map((s) => ({ name: s.name, emoji: s.emoji, duration_sec: s.min * 60, notes: s.notes ?? '' })),
                )
                navigate(`/routines/r/${r.id}`)
              }}
            >
              <span className="rt-template-emoji">{t.emoji}</span>
              <strong>{t.name}</strong>
              <span className="muted small">{t.blurb}</span>
              <span className="muted small">
                {t.steps.length} steps · {humanDuration(total)}
                {t.days_mask ? ` · ${describeDays(t.days_mask)}` : ''}
                {t.start_time ? ` · ${formatTime(t.start_time)}` : ''}
              </span>
              <span className="rt-template-steps">{t.steps.map((s) => s.emoji).join(' ')}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** Every routine, as cards. */
export function AllRoutinesPage() {
  const { data, stepsOf, startRoutine, nameOf, play } = useRoutines()
  const [archived, setArchived] = useState(false)
  const list = data.routines.filter((r) => r.archived === archived).sort(byTime)
  return (
    <div className="rt-page">
      <div className="rt-head">
        <h1>{archived ? 'Archived routines' : 'All routines'}</h1>
        <Link to="/routines/new" className="button primary small push">
          + New routine
        </Link>
      </div>
      {!list.length && <p className="muted">{archived ? 'Nothing archived.' : 'No routines yet.'}</p>}
      <div className="rt-cards">
        {list.map((r) => {
          const steps = stepsOf(r.id)
          return (
            <div key={r.id} className="rt-card" style={{ ['--rt-color' as string]: colorOf(r.color) }}>
              <Link to={`/routines/r/${r.id}`} className="rt-card-link">
                <span className="rt-card-emoji">{r.emoji}</span>
                <strong>{r.name}</strong>
                <span className="muted small">
                  {describeDays(r.days_mask) || 'Not scheduled'}
                  {r.start_time ? ` · ${formatTime(r.start_time)}` : ''}
                </span>
                <span className="muted small">
                  {steps.length} steps · {humanDuration(totalSec(steps))} · {nameOf(r.owner)}
                </span>
              </Link>
              <button type="button" className="small rt-play" onClick={() => startRoutine(r.id)} disabled={!steps.length || !!play}>
                ▶ Start
              </button>
            </div>
          )
        })}
      </div>
      <button type="button" className="link small rt-archived-toggle" onClick={() => setArchived(!archived)}>
        {archived ? '← Back to routines' : `Archived (${data.routines.filter((r) => r.archived).length})`}
      </button>
    </div>
  )
}
