/**
 * The second half of a double tap. When the first half opens or closes a window, goes to another page or checks
 * something off, the second would press whatever is there now. So right after that, a press on the same spot is ignored.
 */
let last = { at: -Infinity, x: 0, y: 0 }
let gone = -Infinity
/** With a mouse the browser counts the clicks; with a finger every tap is the first. */
let mouse = false

/** Call it when what was just pressed isn't there any more. */
export const pressedAway = () => void (gone = performance.now())

const WITHIN_MS = 300
const WITHIN_PX = 32

if (typeof document !== 'undefined') {
  const onPress = (e: MouseEvent) => {
    // Pressed with the keyboard, it isn't anywhere.
    if (!e.detail) return
    const again = gone >= last.at && (!mouse || e.detail > 1) && e.timeStamp - last.at < WITHIN_MS && Math.hypot(e.clientX - last.x, e.clientY - last.y) < WITHIN_PX
    if (again) {
      // Also no keyboard popping up because there's a field now.
      e.preventDefault()
      e.stopPropagation()
    } else if (e.type === 'click') last = { at: e.timeStamp, x: e.clientX, y: e.clientY }
  }
  document.addEventListener('pointerdown', (e) => (mouse = e.pointerType === 'mouse'), true)
  document.addEventListener('mousedown', onPress, true)
  document.addEventListener('click', onPress, true)
}
