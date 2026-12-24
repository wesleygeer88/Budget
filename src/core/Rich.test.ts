import { describe, expect, it } from 'vitest'
import { pieces } from './Rich'

const links = (s: string) => pieces(s).filter((p) => p.url)

describe('web addresses in text', () => {
  it('finds them and leaves the rest', () => {
    expect(pieces('Order filters https://example.com/filters?size=16x25 today')).toEqual([
      { text: 'Order filters ' },
      { text: 'example.com/filters?size=16x25', url: 'https://example.com/filters?size=16x25' },
      { text: ' today' },
    ])
    expect(links('see www.example.org/deals first')).toEqual([{ text: 'www.example.org/deals', url: 'https://www.example.org/deals' }])
  })
  it('leaves a full stop or bracket after it alone', () => {
    expect(links('(at https://example.com/a).')[0].url).toBe('https://example.com/a')
    expect(pieces('Go to https://example.com.').at(-1)).toEqual({ text: '.' })
  })
  it('shows a named link by its name', () => {
    expect(links('Buy [furnace filters](https://example.com/x) soon')).toEqual([{ text: 'furnace filters', url: 'https://example.com/x' }])
  })
  it('never makes a link of anything else', () => {
    expect(links('javascript:alert(1) and [x](javascript:alert(1)) and example.com')).toEqual([])
  })
})
