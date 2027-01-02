import { useRef, type InputHTMLAttributes } from 'react'
import { flushSync } from 'react-dom'
import { money } from '../lib/format'
import { typedAmount } from '../lib/split'
import { amountChars, isSum } from '../lib/sums'
import { parseNumber } from '../lib/utilities'

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'inputMode' | 'type'> & {
  /** What's typed: a number or a sum. `parseAmount` and `parseNumber` say what it comes to. */
  value: string
  onChange(typed: string): void
  /** Always given: inside a <label>, the + and the answer would become part of the name. */
  'aria-label': string
  /** The big one in Add transaction: on a phone it has room for all four signs. The others get a + only. */
  big?: boolean
}

const SIGNS = [
  ['+', '+', 'Plus'],
  ['-', '−', 'Minus'],
  ['x', '×', 'Times'],
  ['/', '÷', 'Divided by'],
]

/**
 * A box for an amount, where a sum works too: "=133+234" shows what it comes to, and becomes that when you leave the box.
 * The number keys on a phone have no + (or - x /), so there are buttons for them. None of it may move what's around it, or a press
 * on Save would miss.
 */
export function AmountInput({ value, onChange, big, onBlur, ...rest }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const sum = isSum(value)
  const total = sum ? parseNumber(value) : null

  const insert = (sign: string) => {
    const el = input.current!
    const from = el.selectionStart ?? value.length
    flushSync(() => onChange(`${value.slice(0, from)}${sign}${value.slice(el.selectionEnd ?? from)}`))
    el.focus()
    el.setSelectionRange(from + 1, from + 1)
  }

  return (
    <span className={big ? 'amount-box big' : 'amount-box'}>
      <input
        {...rest}
        className={big ? 'big-amount' : rest.className}
        ref={input}
        inputMode="decimal"
        value={value}
        onChange={(e) => onChange(amountChars(e.target.value))}
        onBlur={(e) => {
          if (total !== null) onChange(typedAmount(total))
          onBlur?.(e)
        }}
      />
      <span className="amount-keys">
        {(big ? SIGNS : SIGNS.slice(0, 1)).map(([sign, shown, name]) => (
          <button key={sign} type="button" aria-label={name} tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={() => insert(sign)}>
            {shown}
          </button>
        ))}
      </span>
      {sum && (
        <span className="amount-sum" aria-live="polite">
          {total === null ? 'Not finished' : `= ${money(total)}`}
        </span>
      )}
    </span>
  )
}
