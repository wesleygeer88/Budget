import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useBack } from './dialogKeys'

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
    const wide = document.documentElement.clientWidth
    const over = box.right > wide - 8 ? wide - 8 - box.right : box.left < 8 ? 8 - box.left : 0
    if (over) panel.current.style.transform = `translateX(${over}px)`
    // On a phone the bar with the sections covers the bottom.
    const bar = document.querySelector('.tabbar')?.getBoundingClientRect()
    const floor = bar?.height ? bar.top : window.innerHeight
    if (box.bottom > floor - 8 && ref.current.getBoundingClientRect().top > box.height + 12) panel.current.classList.add('up')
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
