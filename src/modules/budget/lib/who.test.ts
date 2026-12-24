import { describe, expect, it } from 'vitest'
import { memberFor } from './who'

describe('which name in Setup is the person signed in', () => {
  const members = ['Will', 'Ann', 'Annabel']
  it.each([
    [{ email: 'x1@example.com', name: 'Ann' }, 'Ann'],
    [{ email: 'will.tester@example.com', name: '' }, 'Will'],
    [{ email: 'annabel@example.com', name: '' }, 'Annabel'],
    [{ email: 'tester@example.com', name: 'Someone' }, undefined],
    [null, undefined],
  ])('%o: %s', (me, who) => expect(memberFor(me, members)).toBe(who))
})
