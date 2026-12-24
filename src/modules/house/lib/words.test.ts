import { describe, expect, it } from 'vitest'
import { callLink, onDate, siteName, warrantyWords, webLink } from './words'

describe('house words', () => {
  it('dates read naturally in a sentence', () => {
    expect(['2027-03-10', '2027-03-09', '2027-02-01', '2026-02-01'].map((d) => onDate(d, '2027-03-10'))).toEqual(['today', 'yesterday', 'Feb 1', 'Feb 1 2026'])
  })
  it('a warranty counts through its last day', () => {
    expect(warrantyWords('2027-03-10', '2027-03-10')).toBe('warranty until today')
    expect(warrantyWords('2027-03-01', '2027-03-10')).toBe('warranty ended Mar 1')
  })
  it.each([
    ['(555) 010-1234', 'tel:5550101234'],
    ['+1 555.010.1234', 'tel:+15550101234'],
    ['555-010-1234 ext. 5', 'tel:5550101234,5'],
    ['555 010 1234 x12', 'tel:5550101234,12'],
  ])('%s is called with %s', (phone, link) => expect(callLink(phone)).toBe(link))
  it('a website works with or without https, and never runs a script', () => {
    expect(webLink('ellis.example/book')).toBe('https://ellis.example/book')
    expect(webLink('HTTP://ellis.example')).toBe('HTTP://ellis.example')
    expect(webLink('javascript:alert(1)')).toBe('https://javascript:alert(1)')
    expect(siteName('https://www.ellis.example/')).toBe('ellis.example')
  })
})
