import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { trapTab, useDialogKeys } from './dialogKeys'

/**
 * App-wide feedback: short messages at the bottom of the screen (with an Undo or another button), and small
 * dialogs that ask "are you sure?" or for a name. Every section uses these, so they look and work the same.
 */

export interface ToastOptions {
  /** A button in the message, usually Undo. */
  action?: { label: string; run: () => void }
  /** Something went wrong. */
  bad?: boolean
  /** How long it stays, in seconds. */
  seconds?: number
  /** Stays until it's answered or dismissed. */
  stay?: boolean
}
interface ToastItem extends ToastOptions {
  id: number
  text: string
}

export interface ConfirmOptions {
  title: string
  text?: ReactNode
  /** Label of the button that goes ahead. */
  confirm?: string
  cancel?: string
  danger?: boolean
}
export interface PromptOptions {
  title: string
  label: string
  value?: string
  placeholder?: string
  confirm?: string
}

type Ask =
  | { kind: 'confirm'; o: ConfirmOptions; done(v: boolean): void }
  | { kind: 'prompt'; o: PromptOptions; done(v: string | null): void }

interface Feedback {
  /** Gives back a function that takes the message away again. */
  toast(text: string, o?: ToastOptions): () => void
  confirm(o: ConfirmOptions): Promise<boolean>
  prompt(o: PromptOptions): Promise<string | null>
}

const Ctx = createContext<Feedback | null>(null)

const useFeedback = () => {
  const c = useContext(Ctx)
  if (!c) throw new Error('Feedback is only available inside FeedbackProvider')
  return c
}
/** Show a short message: `toast('Saved')`, or with a button: `toast('Deleted', { action: { label: 'Undo', run } })`. */
export const useToast = () => useFeedback().toast
/** `if (await confirm({ title: 'Delete it?', danger: true })) …` */
export const useConfirm = () => useFeedback().confirm
/** Closes a window. With something typed in it that isn't saved, it first asks whether to throw that away. */
export function useAskToClose(dirty: boolean, close: () => void) {
  const { confirm } = useFeedback()
  return async () => {
    if (dirty && !(await confirm({ title: 'Close without saving?', text: "What you typed hasn't been saved.", confirm: 'Close', cancel: 'Keep editing', danger: true }))) return
    close()
  }
}
/** `const name = await prompt({ title: 'Rename', label: 'Name', value })`; null when cancelled. */
export const usePrompt = () => useFeedback().prompt

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const [asks, setAsks] = useState<Ask[]>([])
  const seq = useRef(0)
  const latest = useRef(toasts)
  latest.current = toasts

  const dismiss = useCallback((id: number) => setToasts((ts) => ts.filter((t) => t.id !== id)), [])
  const toast = useCallback((text: string, o: ToastOptions = {}) => {
    const id = ++seq.current
    setToasts((ts) => {
      // The same message twice in a row (say, a save that keeps failing) shows once.
      const others = ts.filter((t) => t.action || t.text !== text)
      const newest = others.filter((t) => !t.stay).slice(-2)
      return [...others.filter((t) => t.stay || newest.includes(t)), { id, text, ...o }]
    })
    return () => dismiss(id)
  }, [dismiss])

  const value = useMemo<Feedback>(
    () => ({
      toast,
      confirm: (o) => new Promise((done) => setAsks((a) => [...a, { kind: 'confirm', o, done }])),
      prompt: (o) => new Promise((done) => setAsks((a) => [...a, { kind: 'prompt', o, done }])),
    }),
    [toast],
  )

  // Ctrl+Z / Cmd+Z presses Undo on the newest message that has one.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.key.toLowerCase() !== 'z') return
      if ((e.target as HTMLElement).closest?.('input, textarea, select, [contenteditable]')) return
      const t = [...latest.current].reverse().find((x) => x.action?.label === 'Undo')
      if (!t) return
      e.preventDefault()
      dismiss(t.id)
      t.action!.run()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [dismiss])

  const ask = asks[asks.length - 1]
  const finish = (a: Ask, v: boolean | string | null) => {
    setAsks((all) => all.filter((x) => x !== a))
    ;(a.done as (v: boolean | string | null) => void)(v)
  }

  return (
    <Ctx.Provider value={value}>
      {children}
      {ask && <AskBox key={asks.length} ask={ask} finish={(v) => finish(ask, v)} />}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <Toast key={t.id} t={t} onClose={() => dismiss(t.id)} />
        ))}
      </div>
    </Ctx.Provider>
  )
}

function Toast({ t, onClose }: { t: ToastItem; onClose(): void }) {
  // Stays while the pointer is on it, so there's time to read it or reach for the button.
  const [held, setHeld] = useState(false)
  const close = useRef(onClose)
  close.current = onClose
  const seconds = t.seconds ?? (t.action ? 8 : t.bad ? 7 : 4)
  useEffect(() => {
    if (held || t.stay) return
    const timer = setTimeout(() => close.current(), seconds * 1000)
    return () => clearTimeout(timer)
  }, [held, seconds, t.stay])
  return (
    <div className={t.bad ? 'toast bad' : 'toast'} onMouseEnter={() => setHeld(true)} onMouseLeave={() => setHeld(false)}>
      <span>{t.text}</span>
      {t.action && (
        <button
          type="button"
          className="link"
          onClick={() => {
            onClose()
            t.action!.run()
          }}
        >
          {t.action.label}
        </button>
      )}
      <button type="button" className="icon" aria-label="Dismiss" onClick={onClose}>
        ×
      </button>
    </div>
  )
}

function AskBox({ ask, finish }: { ask: Ask; finish(v: boolean | string | null): void }) {
  const [text, setText] = useState(ask.kind === 'prompt' ? (ask.o.value ?? '') : '')
  const box = useRef<HTMLFormElement>(null)
  const go = useRef<HTMLButtonElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const id = useId()
  const no = () => finish(ask.kind === 'prompt' ? null : false)
  useDialogKeys(no)
  useEffect(() => {
    if (field.current) field.current.select()
    else go.current?.focus()
  }, [])
  const label = ask.kind === 'confirm' ? (ask.o.confirm ?? 'OK') : (ask.o.confirm ?? 'Save')
  const danger = ask.kind === 'confirm' && ask.o.danger
  return (
    <div className="sheet-backdrop over" onMouseDown={(e) => e.target === e.currentTarget && no()}>
      <form
        ref={box}
        className="sheet"
        role={ask.kind === 'confirm' ? 'alertdialog' : 'dialog'}
        aria-modal="true"
        aria-labelledby={id}
        onKeyDown={(e) => trapTab(e, box.current)}
        onSubmit={(e) => {
          e.preventDefault()
          e.stopPropagation()
          if (ask.kind === 'confirm') finish(true)
          else if (text.trim()) finish(text.trim())
        }}
      >
        <h2 id={id} className="sheet-title">
          {ask.o.title}
        </h2>
        {ask.kind === 'confirm' && ask.o.text && <p className="ask-text">{ask.o.text}</p>}
        {ask.kind === 'prompt' && (
          <label className="stacked-field">
            <span>{ask.o.label}</span>
            <input ref={field} autoFocus value={text} placeholder={ask.o.placeholder} onChange={(e) => setText(e.target.value)} />
          </label>
        )}
        <div className="ask-foot">
          <button type="button" onClick={no}>
            {(ask.kind === 'confirm' && ask.o.cancel) || 'Cancel'}
          </button>
          <button ref={go} type="submit" className={danger ? 'danger solid' : 'primary'} disabled={ask.kind === 'prompt' && !text.trim()}>
            {label}
          </button>
        </div>
      </form>
    </div>
  )
}
