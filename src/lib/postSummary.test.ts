import { describe, expect, it } from 'vitest'
import type { Exercise, Session } from '../db/types'
import { bestSet, buildSummary, parseSummary, setText } from './postSummary'

const ex = (id: number, name: string): Exercise => ({ id, name, muscle: 'chest', equipment: 'barbell', notes: 'секретная заметка', restSec: 90, sets: 3, repMin: 6, repMax: 10, weightStep: 2.5 })
const exercises = new Map([[1, ex(1, 'Жим')], [2, ex(2, 'Тяга')]])
const session = (id: number, weight: number, extra: Partial<Session> = {}): Session => ({
  id, status: 'done', startedAt: id * 1e9, finishedAt: id * 1e9 + 3600000, notes: 'личное',
  exercises: [
    { uid: 'a', exerciseId: 1, repMin: 6, repMax: 10, restSec: 90, hint: 'подсказка', superset: 'A', sets: [
      { weight: 40, reps: 10, type: 'warmup', done: true, rpe: null },
      { weight, reps: 8, type: 'normal', done: true, rpe: 9 },
      { weight, reps: 0, type: 'normal', done: true },
      { weight, reps: 8, type: 'normal', done: false },
    ] },
    { uid: 'b', exerciseId: 2, repMin: 6, repMax: 10, restSec: 90, sets: [{ weight: 50, reps: 5, type: 'normal', done: false }] },
  ],
  ...extra,
})

describe('buildSummary', () => {
  const s = session(2, 62.5)
  const sum = buildSummary(s, exercises, [session(1, 60), s, session(3, 100)])
  it('keeps only done sets, counts tonnage without the warm-up', () => {
    expect(sum).toMatchObject({ v: 1, volume: 500, sets: 1 })
    expect(sum.exercises).toEqual([{ name: 'Жим', muscle: 'chest', superset: 'A', sets: [{ w: 40, r: 10, type: 'warmup' }, { w: 62.5, r: 8, type: 'normal', rpe: 9 }] }])
  })
  it('takes records of this workout only', () => {
    expect(sum.records.map((r) => [r.name, r.kind, r.value, r.previous])).toContainEqual(['Жим', 'weight', 62.5, 60])
    expect(sum.records.every((r) => r.weight === 62.5)).toBe(true)
  })
  it('does not leak personal notes, hints or local ids', () => {
    expect(JSON.stringify(sum)).not.toMatch(/секретная|личное|подсказка|exerciseId|uid/)
  })
  it('survives a trip to the server', () => {
    expect(parseSummary(JSON.parse(JSON.stringify(sum)))).toEqual(sum)
  })
  it('a deleted exercise does not break publishing', () => {
    expect(buildSummary(s, new Map(), [s]).exercises[0]).toMatchObject({ name: 'Упражнение', muscle: 'other' })
  })
})

describe('parseSummary', () => {
  it('turns any garbage into something that can be drawn', () => {
    for (const bad of [null, 5, 'x', [], {}, { volume: 'много', exercises: 'нет', records: [null, 1] }, { exercises: [{ name: { a: 1 }, muscle: '<b>', sets: [{ w: null, r: 'x', type: 'zzz' }, null] }] }]) {
      const s = parseSummary(bad)
      expect(s.volume).toBe(0)
      for (const e of s.exercises) expect(e).toEqual({ name: 'Упражнение', muscle: 'other', sets: [{ w: 0, r: 0, type: 'normal' }] })
    }
  })
})

it('describes sets', () => {
  expect([setText({ w: 80, r: 8 }), setText({ w: 0, r: 12 })]).toEqual(['80 кг × 8', '12 повт'])
  expect(bestSet([{ w: 100, r: 3, type: 'warmup' }, { w: 80, r: 6, type: 'normal' }, { w: 80, r: 8, type: 'normal' }])).toMatchObject({ w: 80, r: 8 })
  expect(bestSet([])).toBeNull()
})
