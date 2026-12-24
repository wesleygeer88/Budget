import { describe, expect, it } from 'vitest'
import { findAmong, tellingWords, type Findable } from './find'

const thing = (label: string, more: Partial<Findable> = {}): Findable => ({ key: label, icon: '', label, to: '/', ...more })
const names = (list: Findable[], q: string) => findAmong(list, q).map((f) => `${f.rank} ${f.label}`)

describe('findAmong', () => {
  it('puts the best fit first: the name itself, its start, its words, inside it, then the rest', () => {
    const list = [thing('Lights', { text: 'in the bank' }), thing('Riverbank walk'), thing('Our bank'), thing('Banks & goals'), thing('Bank')]
    expect(names(list, 'bank')).toEqual(['0 Bank', '1 Banks & goals', '2 Our bank', '3 Riverbank walk', '4 Lights'])
  })
  it('keeps the order for equally good ones', () => {
    expect(names([thing('Paint shed'), thing('Paint fence')], 'paint')).toEqual(['1 Paint shed', '1 Paint fence'])
  })
  it('needs every word, in any order, also spread over the name and what else it goes by', () => {
    const list = [thing('Water the plants', { detail: 'Tomorrow', text: 'back garden' }), thing('Water heater', { text: 'basement 50 gallon' })]
    expect(names(list, 'plants water')).toEqual(['2 Water the plants'])
    expect(names(list, 'water garden')).toEqual(['4 Water the plants'])
    expect(names(list, 'heater basement')).toEqual(['4 Water heater'])
    expect(names(list, 'water roof')).toEqual([])
    expect(names(list, 'water tomorrow')).toEqual([]) // only shown, not searched
  })
  it('understands a question, plurals and punctuation', () => {
    const list = [thing('Cordless drill'), thing('Wall paint', { text: 'Living room' })]
    expect(names(list, 'Where is the drill?')).toEqual(['2 Cordless drill'])
    expect(names(list, 'drills')).toEqual(['2 Cordless drill'])
    expect(names(list, 'What paint did we use in the living room?')).toEqual(['4 Wall paint'])
  })
  it('keeps an amount in one piece', () => {
    expect(tellingWords('the plumber, $2,500')).toEqual(['plumber', '$2,500'])
  })
  it('finds nothing for nothing', () => {
    for (const q of ['', '   ', '?']) expect(names([thing('Bank')], q)).toEqual([])
    // Only little words: they're what's meant then.
    expect(names([thing('How to use it')], 'how to')).toEqual(['1 How to use it'])
  })
  it('knows letters beyond a to z', () => {
    expect(names([thing('Café Öl')], 'öl')).toEqual(['2 Café Öl'])
  })
})
