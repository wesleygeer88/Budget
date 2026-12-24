import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useBack } from './dialogKeys'

/** The part of the screen a panel can use: all of it, or what's inside a box around it that cuts off what sticks out. */
function room(el: HTMLElement) {
  // On a phone the bar with the sections covers the bottom, except of a window that's over it.
  const bar = el.closest('[role=dialog]') ? undefined : document.querySelector('.tabbar')?.getBoundingClientRect()
  const all = { left: 0, right: document.documentElement.clientWidth, top: 0, bottom: bar?.height ? bar.top : window.innerHeight }
  for (let box = el.parentElement; box && box !== document.body; box = box.parentElement) {
    if (getComputedStyle(box).overflowX === 'visible') continue
    const r = box.getBoundingClientRect()
    all.left = Math.max(all.left, r.left)
    all.right = Math.min(all.right, r.right)
    all.top = Math.max(all.top, r.top)
    all.bottom = Math.min(all.bottom, r.bottom)
  }
  return { left: all.left + 8, right: all.right - 8, top: all.top + 8, bottom: all.bottom - 8 }
}

/** A button that opens a small floating panel (a menu, a date picker); closes on an outside click or Escape. */
export function Popover({
  button,
  children,
  className,
  title,
  align = 'left',
}: {
  button: ReactNode
  children: (close: () => void) => ReactNode
  className?: string
  title?: string
  align?: 'left' | 'right'
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLSpanElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  useBack(() => setOpen(false), open)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false)
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      // Only this panel closes, not what's behind it too.
      e.stopPropagation()
      e.preventDefault()
      setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [open])
  // Keep the panel on the screen: slide it sideways, and open it upward when there's no room below but there is above.
  useLayoutEffect(() => {
    if (!open || !panel.current || !ref.current) return
    const box = panel.current.getBoundingClientRect()
    const { left, right, top, bottom } = room(ref.current)
    const over = Math.max(left - box.left, Math.min(0, right - box.right))
    if (over) panel.current.style.transform = `translateX(${over}px)`
    if (box.bottom > bottom && ref.current.getBoundingClientRect().top - 4 - box.height > top) panel.current.classList.add('up')
  }, [open])
  return (
    <span className="pop-wrap" ref={ref}>
      <button type="button" className={className ?? 'chip-btn'} title={title} aria-label={title} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {button}
      </button>
      {open && (
        <div ref={panel} className={`popover ${align}`}>
          {children(() => setOpen(false))}
        </div>
      )}
    </span>
  )
}
