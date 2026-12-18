import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { preparePhoto } from '../../../core/photo'
import { matches, placePath, whereIs } from '../lib/places'
import { useHouse } from '../lib/store'

const EXAMPLES = ['Where is the drill?', 'I put the camping tent in the attic', 'The lawn mower blade bolt takes a 15 mm socket', 'What size furnace filter do we use?']

/** Ask the assistant, tell it where things went, or send a photo; plus an instant search. */
export function AskPage() {
  const { data, chat, asking, ask, clearChat } = useHouse()
  const [text, setText] = useState('')
  const [photo, setPhoto] = useState<{ media_type: string; data: string; preview: string } | null>(null)
  const [photoError, setPhotoError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [chat.length, asking])

  const send = () => {
    if (asking || (!text.trim() && !photo)) return
    ask(text.trim(), photo ?? undefined)
    setText('')
    setPhoto(null)
  }

  // Instant matches while typing, without waiting for the assistant.
  const hits = useMemo(() => {
    const q = text.trim()
    if (q.length < 2) return []
    const out: { key: string; label: string; detail: string; to: string }[] = []
    for (const i of data.items) {
      const facts = data.facts.filter((f) => f.item_id === i.id)
      if (matches(`${i.name} ${i.notes} ${facts.map((f) => `${f.label} ${f.value}`).join(' ')}`, q))
        out.push({ key: i.id, label: i.name, detail: whereIs(data.places, data.items, i) || 'place unknown', to: `/house/things?item=${i.id}` })
    }
    for (const f of data.facts.filter((f) => !f.item_id))
      if (matches(`${f.label} ${f.value} ${f.notes}`, q)) out.push({ key: f.id, label: `${f.label}: ${f.value}`, detail: placePath(data.places, f.place_id), to: '/house/info' })
    return out.slice(0, 6)
  }, [text, data])

  return (
    <div className="hs-page hs-ask">
      <div className="hs-head">
        <h1>Ask the house</h1>
        {chat.length > 0 && (
          <button type="button" className="small" onClick={clearChat}>
            New conversation
          </button>
        )}
      </div>

      <div className="hs-chat">
        {chat.length === 0 && (
          <div className="hs-intro">
            <p className="muted">Ask where something is, tell me where you put something, save a fact, or send a photo and I'll add what's in it.</p>
            <div className="hs-chips">
              {EXAMPLES.map((e) => (
                <button key={e} type="button" className="small" onClick={() => setText(e)}>
                  {e}
                </button>
              ))}
            </div>
          </div>
        )}
        {chat.map((t, i) => (
          <div key={i} className={`hs-msg ${t.role}${t.error ? ' error' : ''}`}>
            {t.photo && <img src={t.photo} alt="" />}
            <div>{t.text}</div>
            {t.changes && t.changes.length > 0 && (
              <ul className="hs-changes">
                {t.changes.map((c, j) => (
                  <li key={j}>✓ {c}</li>
                ))}
              </ul>
            )}
          </div>
        ))}
        {asking && <div className="hs-msg assistant muted">Thinking…</div>}
        <div ref={endRef} />
      </div>

      <form
        className="hs-compose"
        onSubmit={(e) => {
          e.preventDefault()
          send()
        }}
      >
        {photo && (
          <div className="hs-photo-preview">
            <img src={photo.preview} alt="Photo to send" />
            <button type="button" className="icon" aria-label="Remove photo" onClick={() => setPhoto(null)}>
              ✕
            </button>
          </div>
        )}
        <div className="hs-compose-row">
          <button type="button" aria-label="Add a photo" title="Add a photo" onClick={() => fileRef.current?.click()}>
            📷
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (!f) return
              try {
                setPhoto(await preparePhoto(f))
                setPhotoError('')
              } catch {
                setPhotoError("Couldn't read that photo. Try a JPEG or PNG.")
              }
            }}
          />
          <input
            className="hs-grow"
            autoFocus
            placeholder={photo ? 'Where is this? e.g. "garage shelf"' : 'Ask or tell me something…'}
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={4000}
          />
          <button type="submit" className="primary" disabled={asking || (!text.trim() && !photo)}>
            Send
          </button>
        </div>
        {photoError && <p className="bad small">{photoError}</p>}
        {hits.length > 0 && (
          <ul className="hs-hits">
            {hits.map((h) => (
              <li key={h.key}>
                <Link to={h.to}>
                  <strong>{h.label}</strong> <span className="muted">{h.detail}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </form>
    </div>
  )
}
