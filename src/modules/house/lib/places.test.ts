import { describe, expect, it } from 'vitest'
import type { Item, Place } from './model'
import { itemAndInside, itemsIn, matches, placePath, placeTree, whereIs } from './places'

const place = (id: string, name: string, parent_id: string | null = null, kind: Place['kind'] = parent_id ? 'spot' : 'room'): Place => ({ id, name, parent_id, kind, notes: '', position: 0 })
const item = (id: string, name: string, place_id: string | null, in_item_id: string | null = null) => ({ id, name, place_id, in_item_id }) as Item

const places = [place('g', 'Garage'), place('s', 'Shelf', 'g'), place('y', 'Yard', null, 'outside'), place('k', 'Kitchen')]
const items = [item('bin', 'Red bin', 's'), item('d', 'Drill', null, 'bin'), item('m', 'Mower', 'y'), item('p', 'Pan', 'k')]

describe('places', () => {
  it('builds paths and the tree in order, outside areas last', () => {
    expect(placePath(places, 's')).toBe('Garage › Shelf')
    expect(placeTree(places).map((t) => `${t.depth}${t.place.name}`)).toEqual(['0Garage', '1Shelf', '0Kitchen', '0Yard'])
  })
  it('finds what is in a place, including inside bins', () => {
    expect(itemsIn(places, items, 'g').map((i) => i.name)).toEqual(['Red bin', 'Drill'])
    expect(whereIs(places, items, items[1])).toBe('Garage › Shelf › in Red bin')
  })
  it('something in a bin is where the bin is, also in a bin in a bin', () => {
    const more = [...items, item('case', 'Bit case', 'k', 'd'), item('bit', 'Bit', null, 'case')]
    expect(whereIs(places, more, more.at(-1)!)).toBe('Garage › Shelf › in Red bin › in Drill › in Bit case')
    expect(whereIs(places, more, more.at(-2)!)).toBe('Garage › Shelf › in Red bin › in Drill')
    expect(itemsIn(places, more, 'k').map((i) => i.name)).toEqual(['Pan'])
    expect([...itemAndInside(more, 'd')]).toEqual(['d', 'case', 'bit'])
  })
  it('keeps the last known place of something in a bin nobody has placed', () => {
    const more = [item('box', 'Box', null), item('pen', 'Pen', 'k', 'box')]
    expect(whereIs(places, more, more[1])).toBe('Kitchen › in Box')
  })
  it('two boxes inside each other do not hang the page', () => {
    const loop = [item('a', 'A', null, 'b'), item('b', 'B', null, 'a')]
    expect(whereIs(places, loop, loop[0])).toContain('in B')
  })
  it('matches every word', () => {
    expect(matches('Drill Garage Shelf', 'drill shelf')).toBe(true)
    expect(matches('Drill Garage', 'drill kitchen')).toBe(false)
  })
})
