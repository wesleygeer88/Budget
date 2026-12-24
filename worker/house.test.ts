import { describe, expect, it } from 'vitest'
import { clean, parseSchedule, RESOURCES } from './house'
import { describeHouse, parseAsk } from './houseAi'

describe('house api: clean', () => {
  it('keeps known fields and checks them', () => {
    expect(clean({ name: 'Drill', quantity: 2.4, junk: 1 }, RESOURCES.items, true)).toEqual({ name: 'Drill', quantity: 2 })
    expect(clean({ quantity: 1 }, RESOURCES.items, true)).toBe('name is required')
    expect(clean({ quantity: -1, name: 'x' }, RESOURCES.items, true)).toBe('quantity is out of range')
    expect(clean({ place_id: 'bad id!' }, RESOURCES.items, false)).toBe('place_id is not a valid id')
    expect(clean({ kind: 'attic' }, RESOURCES.places, false)).toMatch(/kind must be one of/)
  })
  it('clearing a field goes back to its default or null', () => {
    expect(clean({ notes: '', place_id: null }, RESOURCES.items, false)).toEqual({ notes: '', place_id: null })
    expect(clean({ hire_again: null }, RESOURCES.contacts, false)).toEqual({ hire_again: null })
    expect(clean({ hire_again: false }, RESOURCES.contacts, false)).toEqual({ hire_again: 0 })
  })
})

describe('house api: maintenance schedule', () => {
  it('accepts a parsed schedule and rejects bad ones', () => {
    expect(parseSchedule(undefined)).toBeNull()
    expect(parseSchedule({ due_date: '2027-01-01', due_string: 'every 3 months', recurrence: { freq: 'month', interval: 3 } })).toEqual({
      due_date: '2027-01-01',
      due_string: 'every 3 months',
      recurrence: { freq: 'month', interval: 3 },
    })
    expect(parseSchedule({ due_date: 'soon', due_string: 'x' })).toMatch(/due_date/)
    expect(parseSchedule({ due_date: '2027-01-01', due_string: 'x', recurrence: { freq: 'hour' } })).toMatch(/recurrence/)
  })
})

describe('house assistant', () => {
  it('describes the house with full place paths, bins and facts', () => {
    const text = describeHouse({
      places: [
        { id: 'g', name: 'Garage', parent_id: null, kind: 'room', notes: '' },
        { id: 's', name: 'Tool shelf', parent_id: 'g', kind: 'spot', notes: '' },
      ],
      items: [
        { id: 'b', name: 'Red bin', place_id: 's', in_item_id: null, category_id: 'c', quantity: 1, notes: '' },
        { id: 'w', name: 'Socket set', place_id: null, in_item_id: 'b', category_id: 'c', quantity: 1, notes: '' },
      ],
      categories: [{ id: 'c', name: 'Tools' }],
      facts: [
        { item_id: 'w', place_id: null, label: 'Sizes', value: '8-19 mm' },
        { item_id: null, place_id: null, label: 'Furnace filter', value: '16x25x1', notes: '' },
      ],
      maintenance: [],
      contacts: [],
      jobs: [],
      providers: [],
    })
    expect(text).toContain('s | Garage > Tool shelf (spot)')
    expect(text).toContain('w | Socket set | Garage > Tool shelf in "Red bin" | Tools | 1 | Sizes: 8-19 mm')
    expect(text).toContain('Furnace filter: 16x25x1')
  })
  it('something in a bin is where the bin is, and a repair says how long its warranty lasts', () => {
    const at = (id: string, more: object) => ({ id, name: id, place_id: null, in_item_id: null, quantity: 1, ...more })
    const text = describeHouse({
      places: [{ id: 'attic', name: 'Attic', kind: 'room' }, { id: 'garage', name: 'Garage', kind: 'room' }],
      items: [at('tub', { place_id: 'attic' }), at('box', { in_item_id: 'tub', place_id: 'garage' }), at('bell', { in_item_id: 'box' })],
      categories: [],
      facts: [],
      maintenance: [],
      contacts: [{ id: 'pat', name: 'Pat', trade: 'Roofer', phone: '555 0100', email: 'pat@example.com', website: '', hire_again: 1 }],
      jobs: [{ kind: 'repair', title: 'Roof leak', status: 'done', contact_id: 'pat', done_on: '2026-11-02', warranty_until: '2028-11-02' }],
      providers: [],
    })
    expect(text).toContain('bell | bell | Attic in "tub" in "box"')
    expect(text).toContain('Roof leak |  | done | Pat | 2026-11-02 | 2028-11-02')
    expect(text).toContain('Pat | Roofer | 555 0100, pat@example.com | yes')
  })
  it('checks the question and keeps the history alternating', () => {
    expect(parseAsk({})).toBe('Type a question or add a photo')
    expect(parseAsk({ image: { media_type: 'image/tiff', data: 'x' } })).toMatch(/image/)
    const r = parseAsk({
      text: 'where is it',
      history: [
        { role: 'assistant', text: 'hi' },
        { role: 'user', text: 'a' },
        { role: 'user', text: 'b' },
        { role: 'assistant', text: 'c' },
        { role: 'user', text: 'unanswered' },
      ],
    })
    expect(typeof r).toBe('object')
    if (typeof r === 'object') expect(r.history).toEqual([
      { role: 'user', text: 'a\nb' },
      { role: 'assistant', text: 'c' },
    ])
  })
})
