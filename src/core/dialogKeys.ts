import { useEffect, useId, useRef } from 'react'

/** Open dialogs, oldest first. Escape closes only the newest one. */
const open: string[] = []

/** Close the newest open dialog on Escape, and give focus back to where it was once the dialog goes away. */
export function useDialogKeys(onEscape: () => void) {
  const id = useId()
  const escape = useRef(onEscape)
  escape.current = onEscape
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    open.push(id)
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || open[open.length - 1] !== id) return
      e.preventDefault()
      escape.current()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      open.splice(open.indexOf(id), 1)
      if (before?.isConnected) before.focus({ preventScroll: true })
    }
  }, [id])
}

/** True while any dialog is open (single-key shortcuts stay quiet then). */
export const dialogOpen = () => open.length > 0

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
