import { useCallback, useEffect, useRef, useState } from 'react'
import { localDate } from './days'
import { useToast } from './feedback'

/** Something to remind of now. */
export interface Reminder {
  /** What it's about, so a newer one replaces it and `answered(id)` takes it away. */
  id: string
  /** The last day it can come up (YYYY-MM-DD), and what tells it apart from others about the same thing that day. */
  date: string
  at?: string
  text: string
  /** The second line of a notification. */
  detail?: string
  /** The button in the message. */
  action: string
  run(): void
}

const SEEN = 'life-app.reminded.'
const keyOf = (r: Reminder) => `${SEEN}${r.date}.${r.id}${r.at ? `.${r.at}` : ''}`
const CHECK_EVERY = 20_000

/** Whether this browser can show notifications while the app is in the background. Phones only do that for apps with push messages. */
const canNotify = () => 'Notification' in window && matchMedia('(pointer: fine)').matches

/**
 * Reminders while the app is open: `due` is asked every 20 seconds what's due now. Each one comes up once in this browser,
 * as a message that stays until it's answered, and as a notification when those are allowed. More than three at the same
 * moment come as one, which `together` makes of them. Gives back a function that takes away the message about something.
 */
export function useReminders(ready: boolean, due: (now: Date) => Reminder[], together?: (all: Reminder[]) => Reminder): (id: string) => void {
  const toast = useToast()
  const latest = useRef({ due, together })
  latest.current = { due, together }
  const shown = useRef(new Map<string, () => void>())
  const answered = useCallback((id: string) => {
    shown.current.get(id)?.()
    shown.current.delete(id)
  }, [])
  useEffect(() => {
    if (!ready) return
    tidy()
    const left = new Set<string>()
    const check = () => {
      const { due, together } = latest.current
      const fresh = due(new Date()).filter((r) => {
        const key = keyOf(r)
        // Open in several tabs: one that's in the background lets the others go first.
        const wait = document.hidden && !left.has(key)
        if (wait) left.add(key)
        return !wait && !localStorage.getItem(key)
      })
      for (const r of fresh) localStorage.setItem(keyOf(r), '1')
      for (const r of together && fresh.length > 3 ? [together(fresh)] : fresh) {
        answered(r.id)
        const run = () => {
          answered(r.id)
          r.run()
        }
        shown.current.set(r.id, toast(r.text, { action: { label: r.action, run }, stay: true }))
        if (!canNotify() || Notification.permission !== 'granted') continue
        const n = new Notification(r.text, { body: r.detail, tag: keyOf(r) })
        n.onclick = () => {
          window.focus()
          run()
        }
      }
    }
    check()
    const t = setInterval(check, CHECK_EVERY)
    return () => clearInterval(t)
  }, [answered, ready, toast])
  return answered
}

/** Forget which reminders came up on days gone by. */
function tidy() {
  const today = localDate()
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith('life-app.routines.reminded.') || (key.startsWith(SEEN) && key.slice(SEEN.length) < today)) localStorage.removeItem(key)
  }
}

/** A line that asks to allow notifications, until that's answered. */
export function NotifyPrompt({ children }: { children: string }) {
  const [perm, setPerm] = useState(() => (canNotify() ? Notification.permission : 'denied'))
  if (perm !== 'default') return null
  return (
    <div className="notice">
      <span>🔔 {children}</span>
      <button type="button" className="small" onClick={() => Notification.requestPermission().then(setPerm)}>
        Turn on notifications
      </button>
    </div>
  )
}
