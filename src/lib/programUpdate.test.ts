import { describe, expect, it } from 'vitest'
import type { Exercise, ProgramExercise, SessionExercise, SetType } from '../db/types'
import { dayChanges, dayFromSession } from './programUpdate'

const exercises = new Map([1, 2, 3, 4].map((id) => [id, { id, sets: 3 } as Exercise]))
const old: ProgramExercise[] = [{ uid: 'a', exerciseId: 1, sets: 4, repMin: 5, restSec: 200 }, { uid: 'b', exerciseId: 2 }, { uid: 'c', exerciseId: 3, superset: 'A' }, { uid: 'd', exerciseId: 4, superset: 'A' }]
const done = (exerciseId: number, sets = 3, superset?: string, types: SetType[] = []): SessionExercise => ({
  uid: 's' + exerciseId, exerciseId, repMin: 8, repMax: 12, restSec: 90, superset,
  sets: [...types, ...Array<SetType>(sets).fill('normal')].map((type) => ({ weight: 50, reps: 8, type, done: false })),
})
const same = [done(1, 4), done(2), done(3, 3, 'A'), done(4, 3, 'A')]
const run = (list: SessionExercise[]) => {
  const next = dayFromSession(old, list, exercises)
  return { next, changes: dayChanges(old, next, exercises) }
}

describe('updating a program from a workout', () => {
  it('changes nothing when the workout followed the program, even if sets were skipped', () => {
    expect(run(same)).toEqual({ next: old, changes: [] })
  })
  it('does not count warm-up and drop sets', () => {
    expect(run([done(1, 4, undefined, ['warmup', 'drop']), ...same.slice(1)]).changes).toEqual([])
  })
  it('keeps the own rep range and rest of an exercise', () => {
    const { next, changes } = run([done(1, 5), ...same.slice(1)])
    expect(next[0]).toEqual({ ...old[0], sets: 5 })
    expect(changes).toEqual(['количество подходов'])
  })
  it('sees a replaced exercise', () => {
    const { next, changes } = run([done(1, 4), done(9, 2), ...same.slice(2)])
    expect(next[1]).toMatchObject({ exerciseId: 9, sets: 2 })
    expect(changes).toEqual(['добавлено упражнений: 1', 'удалено упражнений: 1'])
  })
  it('sees a new order and does not take it for new supersets', () => {
    expect(run([same[2], same[3], same[0], same[1]]).changes).toEqual(['порядок упражнений'])
  })
  it('sees supersets, but not a mere change of the letter', () => {
    expect(run([done(1, 4, 'B'), done(2, 3, 'B'), ...same.slice(2)]).changes).toEqual(['суперсеты'])
    expect(run([same[0], same[1], done(3, 3, 'C'), done(4, 3, 'C')]).changes).toEqual([])
    expect(run([same[0], same[1], done(3), done(4)]).next[2]).toEqual({ uid: 'c', exerciseId: 3 })
  })
})
