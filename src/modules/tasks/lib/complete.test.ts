import { describe, expect, it } from 'vitest'
import { fillIn, fitting, typingAt } from './complete'
import { matchByName, parseQuickAdd } from './quickAdd'

/** `|` is the cursor. */
const at = (line: string) => typingAt(line.replace('|', ''), line.indexOf('|'))

describe('finishing a word in the add line', () => {
  it('knows which word the cursor is in', () => {
    expect(at('Buy mulch #g|')).toEqual({ sign: '#', typed: 'g', start: 10, end: 12 })
    expect(at('Buy mulch #|')).toMatchObject({ sign: '#', typed: '' })
    expect(at('Buy #ga|r mulch')).toEqual({ sign: '#', typed: 'gar', start: 4, end: 8 })
    expect(at('Call @ph|')).toMatchObject({ sign: '@', typed: 'ph' })
    expect(at('Call +a|')).toMatchObject({ sign: '+' })
    expect(at('Paint #Home /l|')).toMatchObject({ sign: '/', typed: 'l' })
  })
  it('leaves everything else alone', () => {
    for (const line of ['Buy mulch|', 'Buy #g |', 'C++| homework', 'a@b.co|', '/2| of it', '|#g', 'and/or|']) expect(at(line), line).toBeNull()
  })
  it('offers what starts with it, then what has it anywhere', () => {
    const names = (typed: string) => fitting(['Home', 'Garden', 'Side projects', 'Groceries', 'Big garden'].map((name) => ({ name })), typed).map((x) => x.name)
    expect(names('g')).toEqual(['Garden', 'Groceries', 'Big garden'])
    expect(names('sidep')).toEqual(['Side projects'])
    expect(names('')).toHaveLength(5)
    expect(names('zz')).toEqual([])
  })
  it('fills it in so the line reads it back as the same one', () => {
    const line = 'Buy mulch #g tomorrow'
    const next = fillIn(line, typingAt(line, 12)!, 'Side projects')
    expect(next).toEqual({ text: 'Buy mulch #Side-projects tomorrow', cursor: 25 })
    expect(matchByName([{ name: 'Side projects' }], parseQuickAdd(next.text, '2027-01-04').project)).toEqual({ name: 'Side projects' })
    expect(fillIn('Buy #g', typingAt('Buy #g', 6)!, 'Garden')).toEqual({ text: 'Buy #Garden ', cursor: 12 })
  })
})
