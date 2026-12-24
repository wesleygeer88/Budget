import { describe, expect, it } from 'vitest'
import { findInHouse } from './find'
import { EMPTY, type HouseData } from './model'

const at = (id: string, more: object) => ({ id, notes: '', place_id: null, item_id: null, position: 0, ...more })
const data = {
  ...EMPTY,
  places: [at('g', { name: 'Garage', kind: 'room', parent_id: null }), at('l', { name: 'Living room', kind: 'room', parent_id: null })],
  items: [at('drill', { name: 'Cordless drill', place_id: 'g', in_item_id: null, notes: 'blue case' }), at('bat', { name: 'AA battery', in_item_id: null })],
  facts: [at('paint', { topic: 'other', label: 'Wall paint', value: 'Made-Up Gray', place_id: 'l' }), at('bit', { topic: 'size', label: 'Chuck', value: '1/2 in', item_id: 'drill' })],
  contacts: [at('pat', { name: 'Pat', trade: 'Plumber', phone: '555 0100', email: '', website: '' })],
  jobs: [at('j', { title: 'Sink leak', status: 'done', done_on: '2026-11-02', contact_id: 'pat' })],
  maintenance: [at('m', { name: 'Replace HVAC filter', due_string: 'every 3 months', due_date: null })],
  providers: [at('p', { name: 'Made-Up Power', service: 'power', account_number: '77-1234', phone: '', website: '' })],
} as unknown as HouseData
const names = (q: string) => findInHouse(data, q).map((f) => f.label)

describe('findInHouse', () => {
  it.each([
    ['Where is the drill?', ['Cordless drill']],
    ['What paint did we use in the living room?', ['Wall paint: Made-Up Gray']],
    ['blue case', ['Cordless drill']],
    ['drills', ['Cordless drill']],
    ['chuck', ['Cordless drill']],
    ['plumber', ['Pat']],
    ['77-1234', ['Made-Up Power']],
    ['hvac', ['Replace HVAC filter']],
    ['spaceship', []],
    ['?', []],
  ])('%s', (q, expected) => expect(names(q)).toEqual(expected))
  it('puts what is called that before what only mentions it', () => {
    expect(names('pat')).toEqual(['Pat', 'Sink leak'])
    expect(names('garage')).toEqual(['Garage', 'Cordless drill'])
  })
  it('links straight to it', () => {
    expect(findInHouse(data, 'drill')[0]).toMatchObject({ to: '/house/things?item=drill', detail: 'Garage · Chuck: 1/2 in' })
    expect(findInHouse(data, 'sink')[0].to).toBe('/house/jobs?open=j')
  })
})
