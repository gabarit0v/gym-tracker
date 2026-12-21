import { describe, expect, it } from 'vitest'
import { fromInputValue, toInputValue } from './datetime'

describe('datetime-local helpers', () => {
  it('round-trips local time', () => {
    const ts = new Date(2026, 11, 6, 19, 57).getTime()
    expect(toInputValue(ts)).toBe('2026-12-06T19:57')
    expect(fromInputValue('2026-12-06T19:57')).toBe(ts)
  })
  it('returns NaN for empty input', () => {
    expect(fromInputValue('')).toBeNaN()
  })
})
