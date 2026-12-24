import { useEffect, useRef, type RefObject } from 'react'

/** From this far, letting go does it. */
const FAR = 72
/** Moving this far says whether it's a swipe or scrolling. */
const SLOP = 12
/** The browser's own swipe for Back starts at the edge of the screen. */
const EDGE = 24

/**
 * Swiping a row sideways with a finger. While it moves, the row has the class `swiping` with `--swipe` (how far, right
 * is positive) for its looks, and `far` once letting go would do it. Put `touch-action: pan-y` on such rows. Not in
 * something that scrolls sideways itself.
 */
export function useSwipe(ref: RefObject<HTMLElement | null>, enabled: boolean, does: { right(): void; left(): void }) {
  const now = useRef(does)
  now.current = does
  useEffect(() => {
    const el = ref.current
    if (!el || !enabled || el.closest('[data-sideways]')) return
    let start: { x: number; y: number } | null = null
    let dx = 0
    let swiping = false
    const stop = () => {
      start = null
      swiping = false
      el.classList.remove('swiping', 'far')
      el.style.removeProperty('--swipe')
    }
    const onStart = (e: TouchEvent) => {
      const { clientX: x, clientY: y } = e.touches[0]
      // A panel that's open in the row isn't the row.
      if (e.touches.length > 1 || x < EDGE || x > window.innerWidth - EDGE || (e.target as Element).closest('.popover, input')) return stop()
      start = { x, y }
      dx = 0
    }
    const onMove = (e: TouchEvent) => {
      if (!start) return
      dx = e.touches[0].clientX - start.x
      const dy = Math.abs(e.touches[0].clientY - start.y)
      if (!swiping) {
        if (dy > SLOP || el.classList.contains('lifted')) return stop()
        if (Math.abs(dx) < SLOP) return
        swiping = true
      }
      e.preventDefault()
      el.classList.add('swiping')
      const far = Math.abs(dx) >= FAR
      if (far && !el.classList.contains('far')) navigator.vibrate?.(10)
      el.classList.toggle('far', far)
      el.style.setProperty('--swipe', `${dx}px`)
    }
    const onEnd = (e: TouchEvent) => {
      const [did, far] = [swiping, Math.abs(dx) >= FAR]
      stop()
      if (!did) return
      // No tap after a swipe.
      e.preventDefault()
      if (far) now.current[dx > 0 ? 'right' : 'left']()
    }
    el.addEventListener('touchstart', onStart, { passive: true })
    el.addEventListener('touchmove', onMove, { passive: false })
    el.addEventListener('touchend', onEnd)
    el.addEventListener('touchcancel', stop)
    return () => {
      stop()
      el.removeEventListener('touchstart', onStart)
      el.removeEventListener('touchmove', onMove)
      el.removeEventListener('touchend', onEnd)
      el.removeEventListener('touchcancel', stop)
    }
  }, [ref, enabled])
}
