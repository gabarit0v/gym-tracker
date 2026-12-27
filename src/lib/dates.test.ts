import { expect, it } from 'vitest'
import { fmtAgo } from './dates'

it('fmtAgo', () => {
  const now = new Date(2026, 11, 27, 15, 0).getTime()
  const f = (d: number, h: number, m = 0) => fmtAgo(new Date(2026, 11, d, h, m).getTime(), now)
  expect([f(27, 15), f(27, 14, 55), f(27, 9), f(26, 23, 59), f(20, 9)]).toEqual(['только что', '5 мин', '6 ч', 'вчера', '20 дек.'])
  expect(fmtAgo(now + 60000, now)).toBe('только что') // clocks of phones differ a little
})
