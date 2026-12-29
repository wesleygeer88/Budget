import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { localDate } from './days'
import { useBack } from './dialogKeys'
import { OpenAsk } from './openAsk'
import { Rich } from './Rich'
import { api } from './server'

/**
 * Ask Claude: a chat next to the page on computers, over the whole screen on phones. The conversation stays in this
 * browser tab until New conversation; the server (worker/ask.ts) keeps nothing of it.
 */

interface Turn {
  role: 'user' | 'assistant'
  text: string
  /** It didn't work: not part of the conversation, and can be tried again. */
  error?: boolean
}

const KEY = 'life-app.ask'
const EXAMPLES = ['How much is left for groceries this month?', 'What do I have to do this week?', 'Where is the drill?', 'How am I doing with my routines?']

function kept(): Turn[] {
  try {
    const list = JSON.parse(sessionStorage.getItem(KEY) ?? '[]') as unknown
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

/** The person's own day and time: the server's clock is in another time zone. */
function clock() {
  const d = new Date()
  return `${localDate(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** Wraps the page: `children` gets the chat to put next to it. */
export function AskClaude({ children }: { children(panel: ReactNode): ReactNode }) {
  const [open, setOpen] = useState(false)
  const [turns, setTurns] = useState<Turn[]>(kept)
  const [asking, setAsking] = useState(false)
  const [typed, setTyped] = useState('')
  const { pathname, search } = useLocation()
  /** Goes up with every New conversation, so an answer to the old one isn't put in the new one. */
  const conversation = useRef(0)
  const field = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    try {
      sessionStorage.setItem(KEY, JSON.stringify(turns.slice(-40)))
    } catch {
      /* private window: the conversation is still in memory */
    }
  }, [turns])

  const show = useCallback(() => {
    setOpen(true)
    field.current?.focus()
  }, [])
  const close = () => setOpen(false)

  const ask = async (text: string, before: Turn[]) => {
    const mine = conversation.current
    const history = before.filter((t) => !t.error)
    setTurns([...history, { role: 'user', text }])
    setAsking(true)
    let answer: Turn
    try {
      const r = await api<{ reply: string }>('POST', '/ask', { text, history: history.slice(-20), now: clock(), zone: Intl.DateTimeFormat().resolvedOptions().timeZone, page: pathname + search })
      answer = { role: 'assistant', text: r.reply }
    } catch (e) {
      answer = { role: 'assistant', text: (e as Error).message, error: true }
    }
    if (mine !== conversation.current) return
    setTurns((t) => [...t, answer])
    setAsking(false)
  }
  const send = () => {
    const text = typed.trim()
    if (!text || asking) return
    setTyped('')
    // A question that got no answer isn't part of the conversation when another one is asked.
    void ask(text, turns.at(-1)?.error ? turns.slice(0, -2) : turns)
  }
  const again = () => void ask(turns.at(-2)!.text, turns.slice(0, -2))
  const startOver = () => {
    conversation.current++
    setTurns([])
    setAsking(false)
    field.current?.focus()
  }

  const panel = open && (
    <Panel onClose={close}>
      <div className="ask-head">
        <h2>Ask Claude</h2>
        {turns.length > 0 && (
          <button type="button" className="small" onClick={startOver}>
            New conversation
          </button>
        )}
        <button type="button" className="icon" aria-label="Close Ask Claude" onClick={close}>
          ×
        </button>
      </div>
      <Talk turns={turns} asking={asking} onAgain={again}>
        <p className="muted">Ask about your budget, tasks, routines or house. Claude looks it up in the app and answers. It can't change anything yet.</p>
        {EXAMPLES.map((e) => (
          <button key={e} type="button" className="small" onClick={() => void ask(e, [])}>
            {e}
          </button>
        ))}
      </Talk>
      <form
        className="ask-form"
        onSubmit={(e) => {
          e.preventDefault()
          send()
        }}
      >
        <textarea
          ref={field}
          autoFocus
          rows={2}
          aria-label="Your question"
          placeholder="Ask anything…"
          enterKeyHint="send"
          maxLength={4000}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
            e.preventDefault()
            send()
          }}
        />
        <button type="submit" className="primary" disabled={asking || !typed.trim()}>
          Send
        </button>
      </form>
    </Panel>
  )
  return <OpenAsk.Provider value={show}>{children(panel)}</OpenAsk.Provider>
}

function Panel({ onClose, children }: { onClose(): void; children: ReactNode }) {
  useBack(onClose)
  const before = useRef(document.activeElement as HTMLElement | null)
  useEffect(() => {
    const el = before.current
    return () => {
      if (el?.isConnected) el.focus({ preventScroll: true })
    }
  }, [])
  return (
    <aside
      className="ask-panel"
      aria-label="Ask Claude"
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || e.defaultPrevented) return
        e.preventDefault()
        onClose()
      }}
    >
      {children}
    </aside>
  )
}

/** The conversation, or `children` before there is one. */
function Talk({ turns, asking, onAgain, children }: { turns: Turn[]; asking: boolean; onAgain(): void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight })
  }, [turns.length, asking])
  return (
    <div className="ask-talk" ref={box} role="log" aria-label="Conversation">
      {!turns.length && <div className="ask-intro">{children}</div>}
      {turns.map((t, i) => (
        <div key={i} className={`ask-turn ${t.role}${t.error ? ' error' : ''}`}>
          <Rich>{t.text}</Rich>
          {t.error && i === turns.length - 1 && i > 0 && (
            <button type="button" className="small" onClick={onAgain}>
              Try again
            </button>
          )}
        </div>
      ))}
      {asking && <div className="ask-turn assistant muted">Looking it up…</div>}
    </div>
  )
}
