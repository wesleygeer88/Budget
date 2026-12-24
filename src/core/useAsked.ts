import { useEffect, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'

/**
 * Do what the address asks for once (like ?add=1), then take that out of the address, so going back or reloading
 * doesn't do it again. Waits until `ready`.
 */
export function useAsked(key: string, run: (value: string) => void, ready = true) {
  const [params, setParams] = useSearchParams()
  const value = params.get(key)
  const now = useRef(run)
  now.current = run
  useEffect(() => {
    if (value === null || !ready) return
    now.current(value)
    setParams(
      (p) => {
        p.delete(key)
        return p
      },
      { replace: true },
    )
  }, [key, value, ready, setParams])
}
