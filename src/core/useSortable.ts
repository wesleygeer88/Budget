import { useRef, useState, type DragEvent } from 'react'
import { draggingId, hasMouse, setDragging, useDropTarget, useTouchDrag, type DropTarget } from './drag'

/** Where the held row would land: a line above or below this one, or inside it. */
export type Mark = 'above' | 'below' | 'into' | null

/**
 * Makes a row draggable up and down its list, with a mouse or a finger. Put `ref` and `props` on the row, and show
 * `mark` on it. A row with fields in it is dragged by a handle: `drop` goes on the row, `drag` on a `.drag-handle` in it.
 */
export function useSortable<E extends HTMLElement>({
  id,
  label,
  kind = 'row',
  list,
  move,
  can,
  into,
  enabled = true,
  ignore,
}: {
  id: string
  /** What the row is called while it's held. */
  label: string
  /** Only rows of the same kind land between each other. */
  kind?: string
  /** The rows around it, in order. Without it nothing lands next to this row. */
  list?: { id: string; position: number }[]
  /** Something landed next to this row (or had to make room for that). */
  move?(id: string, position: number): void
  can?(held: string): boolean
  /** Another kind of row can be dropped on this one. */
  into?: { kind: string; drop(id: string): void }
  /** Can be picked up. */
  enabled?: boolean
  ignore?: string
}) {
  const ref = useRef<E>(null)
  const [mark, setMark] = useState<Mark>(null)
  const now = useRef<Mark>(null)
  const show = (m: Mark) => {
    now.current = m
    setMark(m)
  }
  const target: DropTarget = {
    hover(y) {
      if (into && draggingId(into.kind)) {
        show('into')
        return true
      }
      const held = draggingId(kind)
      if (!list || !held || held === id || (can && !can(held))) return false
      const box = ref.current!.getBoundingClientRect()
      show(y < box.top + box.height / 2 ? 'above' : 'below')
      return true
    },
    leave: () => show(null),
    drop(held) {
      const m = now.current
      show(null)
      if (m === 'into') return into?.drop(held)
      if (!m || !list || held === id) return
      const others = list.filter((x) => x.id !== held)
      const i = others.findIndex((x) => x.id === id) + (m === 'below' ? 1 : 0)
      const [before, after] = [others[i - 1], others[i]]
      // Two rows can have the same number when you both add one at once; then the rest is numbered again.
      if (before && after && before.position >= after.position) [held, ...others.slice(i).map((x) => x.id)].forEach((x, n) => move?.(x, before.position + 1 + n))
      else move?.(held, before && after ? (before.position + after.position) / 2 : before ? before.position + 1 : after.position - 1)
    },
  }
  useDropTarget(ref, target)
  useTouchDrag(ref, id, label, enabled, ignore, kind)
  const drag = {
    draggable: enabled && hasMouse(),
    onDragStart(e: DragEvent) {
      setDragging(id, kind)
      e.dataTransfer.effectAllowed = 'move'
      e.dataTransfer.setData('text/plain', label)
      if (ref.current && e.currentTarget !== ref.current) e.dataTransfer.setDragImage(ref.current, 10, 10)
    },
    onDragEnd: () => setDragging(null),
  }
  const drop = {
    onDragOver: (e: DragEvent) => void (target.hover(e.clientY) && e.preventDefault()),
    onDragLeave: () => show(null),
    onDrop(e: DragEvent) {
      const held = (now.current === 'into' && into && draggingId(into.kind)) || draggingId(kind)
      if (!held || !now.current) return
      e.preventDefault()
      e.stopPropagation()
      target.drop(held)
    },
  }
  return { ref, mark, drag, drop, props: { ...drag, ...drop } }
}
