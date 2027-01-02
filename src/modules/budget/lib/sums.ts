/**
 * Sums typed in an amount box, like in a spreadsheet: "=133+234", "50-12.25", "3x(4+1)". The = may be left out.
 * Gives the answer, not rounded, or null when it isn't a sum or a number (yet).
 */
export function calculate(input: string): number | null {
  const s = plainSum(input)
  // "--5" or "5+-3" is more likely a slip than meant.
  if (/[+-]{2}/.test(s)) return null
  let i = 0
  const number = (): number => {
    const found = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(i))
    if (!found) return NaN
    i += found[0].length
    return Number(found[0])
  }
  /** A number, something in parentheses, or either with a + or - in front. */
  const one = (): number => {
    if (s[i] === '-') return i++, -one()
    if (s[i] === '+') return i++, one()
    if (s[i] !== '(') return number()
    i++
    const inside = sum()
    return s[i++] === ')' ? inside : NaN
  }
  const product = (): number => {
    let value = one()
    while (s[i] === '*' || s[i] === '/') value = s[i++] === '*' ? value * one() : value / one()
    return value
  }
  const sum = (): number => {
    let value = product()
    while (s[i] === '+' || s[i] === '-') value = s[i++] === '+' ? value + product() : value - product()
    return value
  }
  const value = sum()
  return i === s.length && Number.isFinite(value) ? value : null
}

const plainSum = (input: string) => input.replace(/[$,\s]/g, '').replace(/^=/, '').replace(/[×x]/gi, '*').replace(/÷/g, '/').replace(/[−–]/g, '-')

/** Is it more than a number: does it need working out? */
export const isSum = (input: string): boolean => /^\s*=/.test(input) || /[+*/()]|.-/.test(plainSum(input))

/** What may be typed in an amount box. */
export const amountChars = (typed: string): string => typed.replace(/[^0-9.,$+\-−–*/×xX÷()=\s]/g, '')
