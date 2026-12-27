import { describe, expect, it } from 'vitest'
import type { Exercise, Program, Session, SetEntry } from '../db/types'
import { best, buildTraining, exerciseLines, lastWeeks, pairUp, parseHistory, parseOverview, totals, workoutVolume } from './training'

const ex = (id: number, name: string, p: Partial<Exercise> = {}): Exercise => ({ id, name, muscle: 'chest', equipment: 'barbell', notes: 'секрет', restSec: 90, sets: 3, repMin: 8, repMax: 12, weightStep: 2.5, ...p })
const set = (weight: number, reps: number, p: Partial<SetEntry> = {}): SetEntry => ({ weight, reps, type: 'normal', done: true, ...p })
const at = (s: string) => new Date(s).getTime()
const workout = (id: number, date: string, sets: [number, SetEntry[]][], p: Partial<Session> = {}): Session => ({
  id, status: 'done', startedAt: at(date), finishedAt: at(date) + 3600000, dayName: 'Push', notes: 'секрет',
  exercises: sets.map(([exerciseId, s], i) => ({ uid: String(i), exerciseId, repMin: 8, repMax: 12, restSec: 90, sets: s })), ...p,
})
const list = [ex(1, 'Жим лёжа', { sharedId: 'lib-1' }), ex(2, 'Подтягивания', { muscle: 'back' })]
const sessions = [
  workout(1, '2026-04-06T18:00', [[1, [set(40, 10, { type: 'warmup' }), set(60, 10), set(60, 8, { done: false })]]]),
  workout(2, '2026-12-14T18:00', [[1, [set(80, 5), set(50, 12, { type: 'drop' })]], [2, [set(0, 9)]]]),
  workout(3, '2026-12-16T18:00', [[1, [set(82.5, 5)]]], { finishedAt: at('2026-12-18T18:00') }),
  workout(4, '2026-12-17T18:00', [[1, [set(200, 5)]]], { isDemo: true }),
  workout(5, '2026-12-18T18:00', [[1, [set(200, 5)]]], { status: 'active' }),
]
const program: Program = { id: 1, name: 'Сила', order: 0, inRotation: true, days: [{ id: 'a', name: 'A', exercises: [{ uid: 'x', exerciseId: 1, sets: 5, repMin: 5, repMax: 5 }, { uid: 'y', exerciseId: 2 }, { uid: 'z', exerciseId: 99 }] }] }
const { overview, history } = buildTraining(sessions, list, [program, { ...program, name: 'Демо', isDemo: true }])

describe('buildTraining', () => {
  it('counts the whole history, without demo and unfinished workouts', () => {
    expect(overview).toMatchObject({ workouts: 3, since: at('2026-04-06T18:00') })
    // a workout that was never finished counts as 6 hours at most
    expect(overview.weeks).toEqual([{ week: '2026-12-14', min: 60 + 360, volume: 400 + 600 + 412.5, n: 2 }, { week: '2026-04-06', min: 60, volume: 600, n: 1 }])
  })
  it('leaves out workouts that were not meant for everybody, except for me', () => {
    const some = sessions.map((s, i): Session => (i === 0 ? { ...s, visibility: 'me' } : i === 1 ? { ...s, visibility: 'followers' } : { ...s, visibility: 'all' }))
    expect(buildTraining(some, list, []).overview.workouts).toBe(1)
    expect(buildTraining(some, list, []).history.workouts).toHaveLength(1)
    expect(buildTraining(some, list, [], true).overview.workouts).toBe(3)
  })
  it('takes programs with their own sets and reps, skips deleted exercises', () => {
    expect(overview.programs).toEqual([{ name: 'Сила', days: [{ name: 'A', exercises: [{ name: 'Жим лёжа', sets: 5, reps: [5, 5] }, { name: 'Подтягивания', sets: 3, reps: [8, 12] }] }] }])
  })
  it('keeps only sets that were done and nothing private', () => {
    expect(history.workouts.map((w) => w.e)).toEqual([[[0, [[82.5, 5]]]], [[0, [[80, 5], [50, 12, 'd']]], [1, [[0, 9]]]], [[0, [[40, 10, 'w'], [60, 10]]]]])
    expect(JSON.stringify({ overview, history })).not.toContain('секрет')
  })
  it('survives the trip through the server', () => {
    expect(parseOverview(JSON.parse(JSON.stringify(overview)))).toEqual(overview)
    expect(parseHistory(JSON.parse(JSON.stringify(history)))).toEqual(history)
  })
  it('reads broken data without throwing', () => {
    for (const bad of [null, 5, 'x', [], { workouts: 'x', weeks: 3, programs: [null, { days: [5] }], exercises: {} }]) {
      expect(() => [parseOverview(bad), parseHistory(bad)]).not.toThrow()
    }
    expect(parseHistory({ exercises: [{ name: 'A' }], workouts: [{ d: 1, e: [[7, [[1, 1]]], [0, [['x', 2]]], null] }] }).workouts[0].e).toEqual([[0, [[0, 2]]]])
  })
  it('years of training fit into the limit on the server', () => {
    const many = Array.from({ length: 1600 }, (_, i) => workout(i + 1, '2026-04-06T18:00', Array.from({ length: 8 }, (_, k): [number, SetEntry[]] => [(k % 2) + 1, Array.from({ length: 5 }, () => set(102.5, 12, { type: 'warmup' }))])))
    const t = buildTraining(many, list, [])
    expect(t.overview.workouts).toBe(1600)
    expect(new TextEncoder().encode(JSON.stringify(t.history)).length * 1.25).toBeLessThan(3000000) // Postgres adds spaces
  })
})

describe('lastWeeks', () => {
  it('fills weeks without training, also across a clock change', () => {
    const w = lastWeeks(overview, 12, at('2026-12-20T12:00'))
    expect(w).toHaveLength(12)
    expect(w.at(-1)).toMatchObject({ week: at('2026-12-14T00:00'), n: 2 })
    expect(w.slice(0, -1).every((x) => x.n === 0 && new Date(x.week).getDay() === 1 && new Date(x.week).getHours() === 0)).toBe(true)
  })
})

describe('comparing', () => {
  const mine = exerciseLines(history)
  it('makes one point per workout without warm-ups', () => {
    const bench = mine.find((l) => l.name === 'Жим лёжа')!
    expect(bench.points.map((p) => [p.weight, p.reps, p.volume])).toEqual([[60, 10, 600], [80, 12, 1000], [82.5, 5, 412.5]])
    expect(best(bench, 'weight')).toBe(82.5)
    expect(exerciseLines(history, at('2026-12-15')).map((l) => l.points.length)).toEqual([1])
  })
  it('finds the same exercise by the shared library or by name', () => {
    const friend = buildTraining(
      [workout(1, '2026-12-01T18:00', [[7, [set(70, 8)]], [8, [set(0, 12)]], [9, [set(100, 5)]]])],
      [ex(7, 'Bench press', { sharedId: 'lib-1' }), ex(8, 'подтягивания '), ex(9, 'Присед')], [],
    ).history
    const pairs = pairUp(mine, exerciseLines(friend))
    expect(pairs.map((p) => [p.name, best(p.theirs, 'reps'), p.bodyweight])).toEqual([['Жим лёжа', 8, false], ['Подтягивания', 12, true]])
  })
  it('totals for a period', () => {
    expect(totals(history, at('2026-12-01'))).toEqual({ workouts: 2, min: 420, volume: 1412.5 })
    expect(workoutVolume(history.workouts[2])).toBe(600)
  })
})
