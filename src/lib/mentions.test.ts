import { describe, expect, it } from 'vitest'
import { isMentioned, putMention, splitMentions, typedMention } from './mentions'

describe('splitMentions', () => {
  it('finds names and keeps the rest of the text as it is', () => {
    expect(splitMentions('Жим с @anna_k и @dih9!')).toEqual(['Жим с ', { name: 'anna_k' }, ' и ', { name: 'dih9' }, '!'])
    expect(splitMentions('(@anna_k)')).toEqual(['(', { name: 'anna_k' }, ')'])
    expect(splitMentions('без имён')).toEqual(['без имён'])
    expect(splitMentions('')).toEqual([])
  })
  it('leaves the dot of a sentence outside, but not a dot inside the name', () => {
    expect(splitMentions('Спасибо @an.na.')).toEqual(['Спасибо ', { name: 'an.na' }, '.'])
  })
  it('ignores mail addresses and too short or too long names', () => {
    for (const t of ['me@mail.com', '@ab', '@' + 'a'.repeat(21), '@..a..'.slice(0, 3)]) expect(splitMentions(t)).toEqual([t])
  })
})

describe('isMentioned', () => {
  it('compares the whole name without regard to case', () => {
    expect(isMentioned('с @Anna сегодня', 'anna')).toBe(true)
    expect(isMentioned('с @anna_k сегодня', 'anna')).toBe(false)
  })
})

describe('typing', () => {
  it('knows the beginning of a name before the caret', () => {
    expect(typedMention('Жим с @an', 9)).toEqual({ from: 6, query: 'an' })
    expect(typedMention('@', 1)).toEqual({ from: 0, query: '' })
    expect(typedMention('Жим с @an ', 10)).toBeNull()
    expect(typedMention('me@ma', 5)).toBeNull()
  })
  it('replaces it with the chosen name', () => {
    expect(putMention('Жим с @an', 6, 9, 'anna')).toEqual({ text: 'Жим с @anna ', caret: 12 })
    expect(putMention('с @an и ещё', 2, 5, 'anna')).toEqual({ text: 'с @anna и ещё', caret: 8 })
  })
})
