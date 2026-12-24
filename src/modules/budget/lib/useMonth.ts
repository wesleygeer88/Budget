import { useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { MonthKey } from './model'

/**
 * The month on the screen, kept in the address (?m=2027-01), so a reload or a link stays on it. The usual month isn't
 * marked: a page opened from the menu, or left open overnight on the last day of a month, shows the month you'd expect.
 */
export function useMonth(usual: MonthKey): [MonthKey, (m: MonthKey) => void] {
  const [params, setParams] = useSearchParams()
  const asked = params.get('m') ?? ''
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(asked) ? asked : usual
  const setMonth = useCallback(
    (m: MonthKey) =>
      setParams(
        (p) => {
          if (m === usual) p.delete('m')
          else p.set('m', m)
          return p
        },
        { replace: true },
      ),
    [setParams, usual],
  )
  return [month, setMonth]
}
