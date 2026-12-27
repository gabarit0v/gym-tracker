import { describe, expect, it } from 'vitest'
import type { Exercise, Session } from '../db/types'
import { buildRecap, freshRecap, parsePeriod, periodTitle, previousPeriod, recapPeriods, weekStreak } from './recap'

let id = 0
const at = (y: number, m: number, d: number) => new Date(y, m - 1, d, 18).getTime()
const session = (startedAt: number, weight: number, reps = 8, status: Session['status'] = 'done', exerciseId = 1): Session => ({
  id: ++id, status, startedAt, finishedAt: startedAt + 3600000, notes: '',
  exercises: [{ uid: 'a', exerciseId, repMin: 6, repMax: 10, restSec: 90, sets: [{ weight: weight / 2, reps: 10, type: 'warmup', done: true, rpe: null }, { weight, reps, type: 'normal', done: true, rpe: null }] }],
})
const exercises = new Map([[1, { id: 1, name: 'Жим', muscle: 'chest' } as Exercise], [2, { id: 2, name: 'Тяга', muscle: 'back' } as Exercise]])

describe('periods', () => {
  it('parses ids and rejects garbage', () => {
    expect(parsePeriod('2026-11')).toMatchObject({ kind: 'month', from: new Date(2026, 10, 1).getTime(), to: new Date(2026, 11, 1).getTime() })
    expect(parsePeriod('2026')?.kind).toBe('year')
    for (const bad of ['', '2026-13', '2026-00', 'x', '26-1']) expect(parsePeriod(bad)).toBeNull()
  })
  it('previous month of January is December of the last year', () => {
    expect(previousPeriod(parsePeriod('2026-01')!).id).toBe('2025-12')
    expect(previousPeriod(parsePeriod('2026')!).id).toBe('2025')
  })
  it('titles are in Russian', () => {
    expect(periodTitle(parsePeriod('2026-11')!)).toBe('Ноябрь 2026')
    expect(periodTitle(parsePeriod('2026')!)).toBe('2026 год')
  })
  it('lists only periods with finished workouts, the year above its December', () => {
    const list = recapPeriods([session(at(2025, 12, 5), 50), session(at(2025, 10, 5), 50), session(at(2025, 11, 5), 50, 8, 'active')])
    expect(list.map((p) => p.id)).toEqual(['2025', '2025-12', '2025-10'])
  })
})

describe('freshRecap', () => {
  const list = recapPeriods([session(at(2025, 12, 5), 50), session(at(2025, 3, 5), 50), session(at(2026, 1, 3), 50)])
  it('on January 1 announces the year first, then December', () => {
    const now = at(2026, 1, 1)
    expect(freshRecap(list, [], now)?.id).toBe('2025')
    expect(freshRecap(list, ['2025'], now)?.id).toBe('2025-12')
    expect(freshRecap(list, ['2025', '2025-12'], now)).toBeNull()
  })
  it('a running month is not announced and old ones stay quiet', () => {
    expect(freshRecap(list, [], at(2025, 12, 31))).toBeNull()
    expect(freshRecap(list, [], at(2026, 6, 1))).toBeNull()
  })
})

describe('weekStreak', () => {
  it('counts weeks in a row, the current empty week does not break it', () => {
    const s = [session(at(2026, 12, 2), 50), session(at(2026, 12, 9), 50), session(at(2026, 12, 16), 50)]
    expect(weekStreak(s, at(2026, 12, 18))).toBe(3)
    expect(weekStreak(s, at(2026, 12, 22))).toBe(3)
    expect(weekStreak(s, at(2026, 12, 29))).toBe(0)
  })
  it('works across the autumn clock change', () => {
    expect(weekStreak([session(at(2026, 10, 21), 50), session(at(2026, 10, 28), 50), session(at(2026, 11, 4), 50)], at(2026, 11, 5))).toBe(3)
  })
})

describe('buildRecap', () => {
  const nov = parsePeriod('2026-11')!
  const list = [session(at(2026, 10, 10), 60), session(at(2026, 11, 3), 62.5), session(at(2026, 11, 10), 65), session(at(2026, 11, 12), 100, 5, 'done', 2), session(at(2026, 12, 1), 80), session(at(2026, 11, 20), 200, 8, 'active')]
  const r = buildRecap(nov, list, exercises, [{ date: '2026-10-31', weight: 80 }, { date: '2026-11-30', weight: 77 }, { date: '2026-11-01', weight: 79 }, { date: '2026-12-01', weight: 70 }])

  it('counts only finished workouts of the period, without warm-ups', () => {
    expect(r.totals).toMatchObject({ count: 3, sets: 3, volume: 62.5 * 8 + 65 * 8 + 500 })
    expect(r.previous?.count).toBe(1)
    expect([...r.days.keys()].sort()).toEqual(['2026-11-03', '2026-11-10', '2026-11-12'])
  })
  it('progress is measured against the best before the period, new exercises need growth inside it', () => {
    expect(r.progress.map((x) => x.exerciseId)).toEqual([1])
    expect(r.progress[0].to).toBeGreaterThan(r.progress[0].from)
  })
  it('finds muscles, best workout and body weight change', () => {
    expect(r.muscles.map((m) => m.muscle)).toEqual(['chest', 'back'])
    expect(r.muscles.reduce((a, m) => a + m.share, 0)).toBeCloseTo(1)
    expect(r.best?.volume).toBe(520)
    expect(r.bodyWeight).toEqual({ from: 79, to: 77 })
  })
  it('a year splits workouts by month', () => {
    expect(buildRecap(parsePeriod('2026')!, list, exercises, []).months).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 3, 1])
  })
  it('an empty period does not crash', () => {
    expect(buildRecap(parsePeriod('2020-01')!, list, exercises, [])).toMatchObject({ previous: null, muscles: [], best: null, favorite: null, bodyWeight: null })
  })
})
