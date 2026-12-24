import { useEffect, useRef } from 'react'
import { pressedAway } from './secondTap'

/** Open dialogs, oldest first, each with what closes it. Escape closes only the newest one. */
const open: { current: () => void }[] = []

interface Watcher extends EventTarget {
  destroy(): void
}

/**
 * On Android, the Back button closes what's on top (while `on`) instead of leaving the page. Computers have Escape
 * for that, and iPhones have no Back button.
 */
export function useBack(close: () => void, on = true) {
  const run = useRef(close)
  run.current = close
  useEffect(() => {
    const CloseWatcher = (window as { CloseWatcher?: new () => Watcher }).CloseWatcher
    if (!on || !CloseWatcher || !matchMedia('(pointer: coarse)').matches) return
    let watcher: Watcher
    const watch = () => {
      watcher = new CloseWatcher()
      // The window decides: one with something unsaved asks first, and may stay.
      watcher.addEventListener('cancel', (e) => {
        if (!e.cancelable) return
        e.preventDefault()
        run.current()
      })
      watcher.addEventListener('close', () => {
        run.current()
        watch()
      })
    }
    watch()
    return () => watcher.destroy()
  }, [on])
}

/** Close the newest open dialog on Escape (or Back on Android), and give focus back to where it was once the dialog goes away. */
export function useDialogKeys(onEscape: () => void) {
  useBack(onEscape)
  const escape = useRef(onEscape)
  escape.current = onEscape
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    open.push(escape)
    pressedAway()
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || open.at(-1) !== escape) return
      e.preventDefault()
      escape.current()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      open.splice(open.indexOf(escape), 1)
      pressedAway()
      if (before?.isConnected) before.focus({ preventScroll: true })
    }
  }, [])
}

/** True while any dialog is open (single-key shortcuts stay quiet then). */
export const dialogOpen = () => open.length > 0

/** Close the open dialogs like Escape does, then go on. Not when one of them asks what to do with what was typed. */
export function afterDialogs(run: () => void) {
  const top = open.at(-1)
  if (!top) return run()
  top.current()
  // An open task closes by going back in the browser's history, which takes a moment.
  const wait = (tries: number) => {
    if (!open.includes(top)) afterDialogs(run)
    else if (open.at(-1) === top && tries) setTimeout(() => wait(tries - 1), 20)
  }
  setTimeout(() => wait(10))
}

/** Keep Tab inside the dialog. */
export function trapTab(e: { key: string; shiftKey: boolean; preventDefault(): void }, box: HTMLElement | null) {
  if (e.key !== 'Tab' || !box) return
  const list = [...box.querySelectorAll<HTMLElement>('a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]')].filter(
    (el) => el.offsetParent !== null,
  )
  if (!list.length) return
  const [first, last] = [list[0], list[list.length - 1]]
  const at = document.activeElement
  if (e.shiftKey && (at === first || !box.contains(at))) {
    e.preventDefault()
    last.focus()
  } else if (!e.shiftKey && (at === last || !box.contains(at))) {
    e.preventDefault()
    first.focus()
  }
}
