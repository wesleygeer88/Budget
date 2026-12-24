import { useEffect, useRef, type RefObject } from 'react'

/**
 * Dragging rows in a list. With a mouse it's the browser's own drag and drop; with a finger it's press, hold, then move
 * (a plain swipe still scrolls), or straight away from a `.drag-handle`. Rows and drop zones say what happens over them;
 * both ways use the same answers.
 */
export interface DropTarget {
  /** Something is held over this at this height; false when it can't land here. */
  hover(clientY: number): boolean
  leave(): void
  drop(id: string): void
}

/** The row being dragged (one at a time) and its kind, so that a project, say, can't land among tasks. */
let dragging: { id: string; kind: string } | null = null
export const draggingId = (kind = 'row') => (dragging?.kind === kind ? dragging.id : null)
export const setDragging = (id: string | null, kind = 'row') => {
  dragging = id ? { id, kind } : null
}

const targets = new WeakMap<Element, DropTarget>()

/** Makes an element a place to drop on. */
export function useDropTarget(ref: RefObject<HTMLElement | null>, target: DropTarget) {
  const now = useRef(target)
  now.current = target
  useEffect(() => {
    const el = ref.current
    if (!el) return
    targets.set(el, { hover: (y) => now.current.hover(y), leave: () => now.current.leave(), drop: (id) => now.current.drop(id) })
    return () => void targets.delete(el)
  }, [ref])
}

const HOLD_MS = 350
/** Moving this far before the hold is over means scrolling. */
const SLOP = 10

/** Press, hold and drag with a finger. A press on something matching `ignore` is left alone. */
export function useTouchDrag(ref: RefObject<HTMLElement | null>, id: string, label: string, enabled: boolean, ignore = 'button, input, a', kind = 'row') {
  useEffect(() => {
    const el = ref.current
    if (!el || !enabled) return
    let timer = 0
    let start = { x: 0, y: 0 }
    let ghost: HTMLElement | null = null
    let over: DropTarget | null = null
    /** What it's in, when that scrolls sideways. */
    const board = el.closest<HTMLElement>('[data-sideways]')

    const find = (x: number, y: number): DropTarget | null => {
      for (let at = document.elementFromPoint(x, y); at; at = at.parentElement) {
        const t = targets.get(at)
        if (t?.hover(y)) return t
      }
      return null
    }
    const lift = () => {
      setDragging(id, kind)
      navigator.vibrate?.(15)
      el.classList.add('lifted')
      // Columns don't snap into place while something is held.
      if (board) board.style.scrollSnapType = 'none'
      ghost = document.createElement('div')
      ghost.className = 'drag-ghost'
      ghost.textContent = label
      document.body.append(ghost)
      place(start.x, start.y)
    }
    const place = (x: number, y: number) => {
      if (ghost) ghost.style.transform = `translate(${Math.max(8, x - 60)}px, ${y - 60}px)`
    }
    const stop = () => {
      clearTimeout(timer)
      over?.leave()
      over = null
      ghost?.remove()
      ghost = null
      el.classList.remove('lifted')
      if (board) board.style.scrollSnapType = ''
      setDragging(null)
    }
    const onStart = (e: TouchEvent) => {
      const at = e.target as Element
      if (e.touches.length > 1 || at.closest(ignore)) return stop()
      start = { x: e.touches[0].clientX, y: e.touches[0].clientY }
      if (at.closest('.drag-handle')) lift()
      else timer = window.setTimeout(lift, HOLD_MS)
    }
    const onMove = (e: TouchEvent) => {
      const { clientX: x, clientY: y } = e.touches[0]
      if (!ghost) {
        if (Math.hypot(x - start.x, y - start.y) > SLOP) clearTimeout(timer)
        return
      }
      e.preventDefault()
      place(x, y)
      if (y < 90) window.scrollBy(0, -10)
      else if (y > window.innerHeight - 110) window.scrollBy(0, 10)
      if (x < 40 || x > window.innerWidth - 40) board?.scrollBy(x < 40 ? -14 : 14, 0)
      const next = find(x, y)
      if (next !== over) over?.leave()
      over = next
    }
    const onEnd = (e: TouchEvent) => {
      if (ghost) {
        // No tap after a drag.
        e.preventDefault()
        over?.drop(id)
      }
      stop()
    }
    const noMenu = (e: Event) => ghost && e.preventDefault()
    el.addEventListener('touchstart', onStart, { passive: true })
    el.addEventListener('touchmove', onMove, { passive: false })
    el.addEventListener('touchend', onEnd)
    el.addEventListener('touchcancel', stop)
    el.addEventListener('contextmenu', noMenu)
    return () => {
      stop()
      el.removeEventListener('touchstart', onStart)
      el.removeEventListener('touchmove', onMove)
      el.removeEventListener('touchend', onEnd)
      el.removeEventListener('touchcancel', stop)
      el.removeEventListener('contextmenu', noMenu)
    }
  }, [ref, id, label, enabled, ignore, kind])
}

/** Fingers use press-and-hold instead of the browser's own drag. */
export const hasMouse = () => window.matchMedia('(pointer: fine)').matches
