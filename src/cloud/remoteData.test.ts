import { describe, expect, it } from 'vitest'
import { mergeFirstPage } from './remoteData'
import { likePattern } from './social'

const p = (n: number, v = '') => ({ id: `${n}${v ? '' : ''}`, created_at: `2026-01-${String(n).padStart(2, '0')}`, v })

describe('mergeFirstPage', () => {
  it('adds new, updates changed, drops deleted, keeps older pages', () => {
    const shown = [p(9), p(8), p(7), p(5), p(4)]
    const merged = mergeFirstPage(shown, [p(10), p(9, 'new'), p(7)], 3)
    expect(merged.map((x) => x.id)).toEqual(['10', '9', '7', '5', '4'])
    expect(merged[1].v).toBe('new')
  })
  it('a short page is the whole list', () => {
    expect(mergeFirstPage([p(3), p(2)], [p(3)], 3)).toEqual([p(3)])
    expect(mergeFirstPage([p(3)], [], 3)).toEqual([])
  })
})

it('likePattern: special letters of a search are plain letters in a nickname', () => {
  expect(likePattern(' @ivan_p ')).toBe('ivan\\_p')
  expect(likePattern('50%\\')).toBe('50\\%\\\\')
})
