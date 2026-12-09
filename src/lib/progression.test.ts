import { describe, expect, it } from 'vitest'
import { deload, doubleProgression, isStalled, roundToStep, suggestNext } from './progression'
import { epley1RM } from './oneRm'
import { calcPlates } from './plates'

const cfg = { sets: 3, repMin: 8, repMax: 12, weightStep: 2.5 }
const s = (weight: number, reps: number) => ({ weight, reps })

describe('doubleProgression', () => {
  it('adds a rep to sets below the top', () => {
    const r = doubleProgression([s(60, 12), s(60, 10), s(60, 9)], cfg)
    expect(r.kind).toBe('add-reps')
    expect(r.sets).toEqual([s(60, 12), s(60, 11), s(60, 10)])
  })
  it('adds weight and resets reps when every set hit the top', () => {
    const r = doubleProgression([s(60, 12), s(60, 12), s(60, 13)], cfg)
    expect(r.kind).toBe('add-weight')
    expect(r.sets).toEqual([s(62.5, 8), s(62.5, 8), s(62.5, 8)])
  })
  it('does not add weight if fewer sets than planned were done', () => {
    const r = doubleProgression([s(60, 12), s(60, 12)], cfg)
    expect(r.kind).toBe('add-reps')
    expect(r.sets).toHaveLength(3)
  })
  it('returns "first" with no history', () => {
    expect(doubleProgression([], cfg).kind).toBe('first')
  })
  it('respects per-exercise step', () => {
    const r = doubleProgression([s(20, 15), s(20, 15)], { sets: 2, repMin: 10, repMax: 15, weightStep: 2 })
    expect(r.sets[0]).toEqual(s(22, 10))
  })
})

describe('deload', () => {
  const stuck = [[s(60, 10)], [s(60, 9)], [s(60, 10)], [s(57.5, 12)]]
  it('detects 3 sessions without progress', () => {
    expect(isStalled(stuck)).toBe(true)
  })
  it('is not stalled when reps grow', () => {
    expect(isStalled([[s(60, 8)], [s(60, 9)], [s(60, 9)], [s(60, 9)]])).toBe(false)
    expect(isStalled([[s(60, 8)], [s(60, 8)], [s(60, 8)], [s(60, 9)]])).toBe(false)
  })
  it('needs at least 4 sessions', () => {
    expect(isStalled([[s(60, 8)], [s(60, 8)], [s(60, 8)]])).toBe(false)
  })
  it('suggests -10% rounded down to the step', () => {
    expect(deload([s(62.5, 10)], cfg).sets[0].weight).toBe(55)
  })
  it('no deload when the new rep range is already beaten', () => {
    const h = [[s(75, 10), s(75, 9), s(75, 9)], [s(75, 9), s(75, 9), s(75, 9)], [s(75, 10), s(75, 9), s(75, 9)], [s(75, 10), s(75, 9), s(75, 9)]]
    const r = suggestNext(h, { sets: 3, repMin: 5, repMax: 7, weightStep: 2.5 })
    expect(r.kind).toBe('add-weight')
    expect(r.sets[0]).toEqual(s(77.5, 5))
  })
  it('suggestNext picks deload when stalled', () => {
    expect(suggestNext(stuck, cfg).kind).toBe('deload')
  })
})

describe('epley1RM', () => {
  it('computes Epley', () => {
    expect(epley1RM(100, 10)).toBe(133.3)
    expect(epley1RM(100, 1)).toBe(100)
    expect(epley1RM(0, 5)).toBe(0)
    expect(epley1RM(80, 0)).toBe(0)
  })
})

describe('calcPlates', () => {
  const plates = [25, 20, 15, 10, 5, 2.5, 1.25]
  it('loads 100 kg on a 20 kg bar', () => {
    expect(calcPlates(100, 20, plates).perSide).toEqual([25, 15])
  })
  it('handles small plates without float errors', () => {
    const r = calcPlates(62.5, 20, plates)
    expect(r.perSide).toEqual([20, 1.25])
    expect(r.remainder).toBe(0)
  })
  it('reports remainder when exact load is impossible', () => {
    const r = calcPlates(61, 20, plates)
    expect(r.achieved).toBe(60)
    expect(r.remainder).toBe(1)
  })
  it('returns empty for bar only', () => {
    expect(calcPlates(20, 20, plates).perSide).toEqual([])
  })
})

describe('roundToStep', () => {
  it('rounds', () => expect(roundToStep(61.3, 2.5)).toBe(62.5))
})
