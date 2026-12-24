import { createContext, useContext } from 'react'

/** Opening Search from anywhere (the window itself is in Search.tsx, which knows all the sections). */
export const OpenSearch = createContext<() => void>(() => {})
export const useOpenSearch = () => useContext(OpenSearch)

export const MAC = /Mac|iPhone|iPad/.test(navigator.platform)
/** What to press for it, as shown on the button. */
export const searchKeys = MAC ? '⌘K' : 'Ctrl K'

export const SearchIcon = () => (
  <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
    <circle cx="6.8" cy="6.8" r="4.8" />
    <path d="m10.5 10.5 4 4" />
  </svg>
)
