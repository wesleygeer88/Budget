import { useEffect, useId, useState, type KeyboardEvent, type ReactNode } from 'react'

export interface Suggestion {
  key: string
  label: ReactNode
  /** Smaller, at the end of the line. */
  hint?: ReactNode
  pick(): void
}

/**
 * Ways to finish what's being typed, in a list right under the field. Press one, or move through them with the arrows
 * and pick with Enter or Tab; Escape puts the list away. With `first`, the first one is ready to be picked.
 *
 * Put `list` after the field inside a `suggest-box`, spread `field` on the field, and let `onKey` see keys first: it says
 * whether it used one.
 */
export function useSuggestions(items: Suggestion[], first = false) {
  const id = useId()
  const what = items.map((s) => s.key).join('\n')
  const [at, setAt] = useState(first ? 0 : -1)
  /** The list that was put away; another one shows again. */
  const [away, setAway] = useState<string | null>(null)
  useEffect(() => {
    setAt(first ? 0 : -1)
    setAway(null)
  }, [what, first])
  const open = items.length > 0 && away !== what

  const onKey = (e: KeyboardEvent): boolean => {
    if (!open || e.nativeEvent.isComposing) return false
    if (e.key === 'ArrowDown') setAt((i) => (i + 1) % items.length)
    else if (e.key === 'ArrowUp') setAt((i) => (i > 0 ? i : items.length) - 1)
    else if ((e.key === 'Enter' || (e.key === 'Tab' && !e.shiftKey)) && items[at]) items[at].pick()
    else if (e.key === 'Escape') setAway(what)
    else return false
    e.preventDefault()
    return true
  }

  return {
    onKey,
    field: {
      role: 'combobox',
      autoComplete: 'off',
      'aria-autocomplete': 'list' as const,
      'aria-expanded': open,
      'aria-controls': open ? id : undefined,
      'aria-activedescendant': open && at >= 0 ? `${id}-${at}` : undefined,
      onBlur: () => setAway(what),
    },
    list: open && (
      <ul className="suggest" role="listbox" id={id}>
        {items.map((s, i) => (
          <li
            key={s.key}
            id={`${id}-${i}`}
            role="option"
            aria-selected={i === at}
            // The field keeps the cursor (and a phone its keyboard).
            onMouseDown={(e) => e.preventDefault()}
            onMouseMove={() => setAt(i)}
            onClick={s.pick}
          >
            <span>{s.label}</span>
            {s.hint && <span className="muted small">{s.hint}</span>}
          </li>
        ))}
      </ul>
    ),
  }
}
