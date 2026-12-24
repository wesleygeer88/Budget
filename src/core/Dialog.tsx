import { useEffect, useId, useRef, type FormEvent, type ReactNode } from 'react'
import { trapTab, useDialogKeys } from './dialogKeys'
import { useConfirm } from './feedback'

/**
 * A box in the middle of the screen on computers, a sheet from the bottom on phones. Escape or clicking outside
 * closes it; with `dirty` set it first asks whether to throw away what was typed.
 */
export function Dialog({
  title,
  label,
  onClose,
  onSubmit,
  dirty = false,
  className = '',
  children,
}: {
  title: string
  /** What the dialog is called for screen readers, when that isn't its title. */
  label?: string
  onClose(): void
  /** Makes the dialog a form: Enter in a field saves it. */
  onSubmit?(): void
  dirty?: boolean
  className?: string
  children: ReactNode
}) {
  const confirm = useConfirm()
  const box = useRef<HTMLFormElement>(null)
  const titleId = useId()
  const close = async () => {
    if (dirty && !(await confirm({ title: 'Close without saving?', text: "What you typed hasn't been saved.", confirm: 'Close', cancel: 'Keep editing', danger: true }))) return
    onClose()
  }
  useDialogKeys(() => void close())
  useEffect(() => {
    if (!box.current?.contains(document.activeElement)) box.current?.focus({ preventScroll: true })
  }, [])
  return (
    <div className="sheet-backdrop" onMouseDown={(e) => e.target === e.currentTarget && void close()}>
      <form
        ref={box}
        tabIndex={-1}
        className={`sheet ${className}`}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        aria-labelledby={label ? undefined : titleId}
        style={{ outline: 'none' }}
        onKeyDown={(e) => trapTab(e, box.current)}
        onSubmit={(e: FormEvent) => {
          e.preventDefault()
          e.stopPropagation()
          onSubmit?.()
        }}
      >
        <h2 id={titleId} className="sheet-title">
          {title}
        </h2>
        {children}
      </form>
    </div>
  )
}
