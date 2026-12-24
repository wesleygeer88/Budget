import { useEffect, useRef, useState, type InputHTMLAttributes } from 'react'
import { sensibleDay } from './days'

type Rest = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange'>

/**
 * A day (or, with `month`, a month) to pick or type. While a year is being typed ("0002", "0020"…) it isn't a real date
 * yet, so it's only handed on once it makes sense. Until then its form can't be saved, and the browser says why.
 */
export function DateInput({ value, onChange, month, ...rest }: Rest & { value: string; onChange(day: string): void; month?: boolean }) {
  const [typed, setTyped] = useState<string | null>(null)
  const ref = useRef<HTMLInputElement>(null)
  // Something else picked the day meanwhile (a shortcut).
  useEffect(() => setTyped(null), [value])
  useEffect(() => ref.current?.setCustomValidity(typed === null ? '' : 'Check the year of this date.'), [typed])
  return (
    <input
      {...rest}
      ref={ref}
      type={month ? 'month' : 'date'}
      value={typed ?? value}
      onChange={(e) => {
        const day = e.target.value
        const odd = day !== '' && !sensibleDay(day)
        setTyped(odd ? day : null)
        if (!odd) onChange(day)
      }}
    />
  )
}
