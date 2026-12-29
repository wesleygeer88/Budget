import { createContext, useContext } from 'react'

/** Opening Ask Claude from anywhere (the chat itself is in AskClaude.tsx). */
export const OpenAsk = createContext<() => void>(() => {})
export const useOpenAsk = () => useContext(OpenAsk)

export const AskIcon = () => (
  <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M2 3.5h12v8H7.5L4.5 14v-2.5H2z" />
  </svg>
)
