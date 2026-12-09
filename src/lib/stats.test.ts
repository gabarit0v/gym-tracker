import { describe, expect, it } from 'vitest'
import type { Program, Session } from '../db/types'
import { personalRecords, sessionVolume } from './stats'
import { nextInRotation } from './rotation'

const set = (weight: number, reps: number, type: 'normal' | 'warmup' = 'normal') => ({ weight, reps, type, done: true })
const sess = (id: number, day: number, sets: ReturnType<typeof set>[], extra: Partial<Session> = {}): Session => ({
  id, status: 'done', startedAt: day * 86400000, notes: '',
  exercises: [{ uid: 'x', exerciseId: 1, repMin: 8, repMax: 12, restSec: 90, sets }],
  ...extra,
})

describe('stats', () => {
  it('ignores warmups in volume', () => {
    expect(sessionVolume(sess(1, 1, [set(20, 10, 'warmup'), set(60, 10)]))).toBe(600)
  })
  it('records PRs after the baseline session', () => {
    const prs = personalRecords([sess(1, 1, [set(60, 10)]), sess(2, 2, [set(60, 11)]), sess(3, 3, [set(62.5, 8)])])
    expect(prs.some((p) => p.kind === 'reps' && p.sessionId === 2)).toBe(true)
    expect(prs.some((p) => p.kind === 'weight' && p.sessionId === 3 && p.value === 62.5)).toBe(true)
    expect(prs.find((p) => p.sessionId === 1)).toBeUndefined()
  })
})

describe('rotation', () => {
  const programs: Program[] = [
    { id: 1, name: 'A', order: 0, inRotation: true, days: [{ id: 'a1', name: 'Push', exercises: [] }, { id: 'a2', name: 'Pull', exercises: [] }] },
    { id: 2, name: 'B', order: 1, inRotation: true, days: [{ id: 'b1', name: 'Legs', exercises: [] }] },
  ]
  it('starts from the first slot', () => {
    expect(nextInRotation(programs, [])?.dayId).toBe('a1')
  })
  it('moves to the next day and wraps around', () => {
    expect(nextInRotation(programs, [sess(1, 1, [], { programId: 1, dayId: 'a2' })])?.dayId).toBe('b1')
    expect(nextInRotation(programs, [sess(1, 1, [], { programId: 2, dayId: 'b1' })])?.dayId).toBe('a1')
  })
})

import { pctChange, periodTotals, tonnageBuckets } from './stats'

describe('periods', () => {
  const day = 86400000
  const mk = (id: number, d: number, w: number): Session => sess(id, d, [set(w, 10)])
  const all = [mk(1, 1, 50), mk(2, 8, 50), mk(3, 20, 60), mk(4, 25, 60)]
  it('splits totals by period', () => {
    expect(periodTotals(all, 0, 10 * day).count).toBe(2)
    expect(periodTotals(all, 10 * day, 30 * day)).toMatchObject({ count: 2, volume: 1200 })
  })
  it('percent change', () => {
    expect(pctChange(1200, 1000)).toBe(20)
    expect(pctChange(5, 0)).toBeNull()
  })
  it('buckets tonnage by month without gaps', () => {
    const b = tonnageBuckets(all, new Map(), 0, 100 * day, 'month')
    expect(b.length).toBeGreaterThanOrEqual(3)
    expect(b.reduce((a, x) => a + x.total, 0)).toBe(2200)
  })
})
