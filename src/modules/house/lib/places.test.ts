import { describe, expect, it } from 'vitest'
import type { Item, Place } from './model'
import { itemsIn, matches, placePath, placeTree, whereIs } from './places'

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
  it('matches every word', () => {
    expect(matches('Drill Garage Shelf', 'drill shelf')).toBe(true)
    expect(matches('Drill Garage', 'drill kitchen')).toBe(false)
  })
})
