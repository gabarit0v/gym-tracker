import { describe, expect, it } from 'vitest'
import { nextNav } from './nav'

describe('nextNav', () => {
  it('pushes when opening a nested screen', () => {
    expect(nextNav(['/'], '/history/5')).toEqual({ kind: 'push', stack: ['/', '/history/5'] })
  })
  it('pops when returning to the previous screen', () => {
    expect(nextNav(['/stats', '/stats/exercise/1'], '/stats')).toEqual({ kind: 'pop', stack: ['/stats'] })
  })
  it('switches tabs without a side slide, in both directions', () => {
    expect(nextNav(['/'], '/stats').kind).toBe('tab')
    expect(nextNav(['/', '/stats'], '/').kind).toBe('tab')
  })
  it('jumping from a nested screen to another tab is a tab switch', () => {
    expect(nextNav(['/stats', '/history/5'], '/settings').kind).toBe('tab')
  })
})
