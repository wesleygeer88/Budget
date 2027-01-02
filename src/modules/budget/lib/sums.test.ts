import { describe, expect, it } from 'vitest'
import { amountChars, isSum } from './sums'
import { parseAmount, parseNumber } from './utilities'

describe('sums in an amount box', () => {
  it('adds up, with or without the =', () => {
    expect(parseAmount('=133+234')).toBe(367)
    expect(parseAmount('133+234')).toBe(367)
    expect(parseAmount(' = $1,000.50 + 2 ')).toBe(1002.5)
    expect(parseAmount('0.1+0.2')).toBe(0.3)
  })
  it('takes away, multiplies and divides, in the usual order', () => {
    expect(parseAmount('=50-12.25')).toBe(37.75)
    expect(parseAmount('10-2-3')).toBe(5)
    expect(parseAmount('2+3*4')).toBe(14)
    expect(parseAmount('(2+3)*4')).toBe(20)
    expect(parseAmount('100/3')).toBe(33.33)
    expect(parseAmount('24÷2×3')).toBe(36)
    expect(parseAmount('12.50x4')).toBe(50)
    expect(parseAmount('3 X 2')).toBe(6)
    expect(parseAmount('-10+4')).toBe(-6)
    expect(parseAmount('10*-2')).toBe(-20)
  })
  it('a sum that comes to nothing is 0, which is no amount', () => {
    expect(parseNumber('5-5')).toBe(0)
    expect(parseAmount('5-5')).toBeNull()
  })
  it('says no to what is not finished or wrong', () => {
    for (const bad of ['=', '133+', '=133+', '(1+2', '1+2)', '5/0', '1.2.3+1', '2(3)', '1**2', '()', '1=2', '--5', '5--3', '5++3']) expect(parseNumber(bad)).toBeNull()
  })
  it('tells a sum from a plain number', () => {
    for (const yes of ['=5', '1+2', '5-3', '-5-3', '2*3', '2x3', '133+']) expect(isSum(yes)).toBe(true)
    for (const no of ['', '5', '-5', '$1,084.50', ' -5 ']) expect(isSum(no)).toBe(false)
  })
  it('letters cannot be typed', () => {
    expect(amountChars('=12a+3 b')).toBe('=12+3 ')
  })
})
