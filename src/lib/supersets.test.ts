import { describe, expect, it } from 'vitest'
import { gather, join, leave, placeInSet, removeOne, reorder } from './supersets'

/** "a bA cA" -> exercises a, b, c where b and c share superset A */
const L = (s: string) => s.split(' ').map((x) => ({ uid: x[0], superset: x[1] as string | undefined }))
const S = (l: { uid: string; superset?: string }[]) => l.map((e) => e.uid + (e.superset ?? '')).join(' ')

describe('supersets', () => {
  it('jumps to the chosen exercise, over the ones in between', () => {
    expect(S(join(L('a b c d'), 'a', 'c'))).toBe('b aA cA d')
    expect(S(join(L('a b c d'), 'd', 'b'))).toBe('a bA dA c')
    expect(S(join(L('a b'), 'a', 'b'))).toBe('aA bA')
  })
  it('joins an existing superset at the edge of its block', () => {
    expect(S(join(L('aA bA c d'), 'd', 'a'))).toBe('aA bA dA c')
    expect(S(join(L('a b cA dA'), 'a', 'd'))).toBe('b aA cA dA')
  })
  it('takes a free letter and never leaves a superset of one', () => {
    expect(S(join(L('aA bA c d'), 'd', 'c'))).toBe('aA bA cB dB')
    expect(S(join(L('aA bA cB dB'), 'b', 'c'))).toBe('a bB cB dB')
    expect(join(L('aA bA'), 'a', 'b')).toHaveLength(2)
  })
  it('leaves without tearing the block', () => {
    expect(S(leave(L('aA bA cA d'), 'b'))).toBe('aA cA b d')
    expect(S(leave(L('aA bA cA d'), 'a'))).toBe('a bA cA d')
    expect(S(leave(L('aA bA cA d'), 'c'))).toBe('aA bA c d')
    expect(S(leave(L('aA bA c'), 'b'))).toBe('a b c')
    expect(S(leave(L('a b'), 'b'))).toBe('a b')
  })
  it('dragging inside a block joins, dragging away leaves', () => {
    expect(S(reorder(L('aA bA c'), 2, 1))).toBe('aA cA bA')
    expect(S(reorder(L('aA bA cA d'), 0, 3))).toBe('bA cA d a')
    expect(S(reorder(L('aA bA c'), 0, 2))).toBe('b c a')
    expect(S(reorder(L('aA bA c'), 0, 1))).toBe('bA aA c')
    expect(S(reorder(L('aA bA c'), 2, 0))).toBe('c aA bA')
    expect(S(reorder(L('a b c'), 0, 2))).toBe('b c a')
    expect(S(reorder(L('a b'), 0, 5))).toBe('a b')
  })
  it('every drag keeps all exercises and whole blocks', () => {
    const list = L('aA bA cB dB eB f')
    for (let i = 0; i < 6; i++)
      for (let j = 0; j < 6; j++) {
        const r = reorder(list, i, j)
        expect(r.map((e) => e.uid).sort().join('')).toBe('abcdef')
        expect(S(gather(r))).toBe(S(r))
      }
  })
  it('gathers scattered letters of an old program', () => {
    expect(S(gather(L('aA b cA dB')))).toBe('aA cA b d')
  })
  it('removing the partner ends the superset', () => {
    expect(S(removeOne(L('aA bA c'), 'a'))).toBe('b c')
  })
  it('knows the place in the block', () => {
    expect(placeInSet(L('a bA cA'), 2)).toEqual({ letter: 'A', color: 1, n: 2, first: false, last: true })
    expect(placeInSet(L('a bA cA'), 0)).toBeNull()
  })
})
