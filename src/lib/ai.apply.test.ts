import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '../db/db'
import { applyActions, describeAction, parseAnswer } from './ai'

beforeEach(async () => {
  await Promise.all([db.exercises.clear(), db.programs.clear()])
  await db.programs.add({ name: 'Push A', order: 0, inRotation: true, days: [{ id: 'd1', name: 'Push A', exercises: [] }] })
})

describe('applyActions', () => {
  it('creates an exercise locally and adds it to a day', async () => {
    const { actions } = parseAnswer(
      'Добавь.\n```actions\n[{"type":"create_exercise","name":"Жим в Смите","muscle":"chest","equipment":"machine","sets":3,"repMin":8,"repMax":10},{"type":"add_exercise","program":"Push A","day":"Push A","exercise":"Жим в Смите","sets":3,"repMin":8,"repMax":10}]\n```',
    )
    expect(await applyActions(actions!)).toEqual([])
    const ex = await db.exercises.toArray()
    expect(ex).toHaveLength(1)
    expect(ex[0]).toMatchObject({ name: 'Жим в Смите', muscle: 'chest', equipment: 'machine', repMax: 10 })
    const p = (await db.programs.toArray())[0]
    expect(p.days[0].exercises[0].exerciseId).toBe(ex[0].id)
  })
  it('does not duplicate an existing exercise and clamps bad values', async () => {
    await applyActions([{ type: 'create_exercise', name: 'Тест', muscle: 'nonsense', sets: 99, repMin: 12, repMax: 5 }])
    await applyActions([{ type: 'create_exercise', name: 'тест' }])
    const ex = await db.exercises.toArray()
    expect(ex).toHaveLength(1)
    expect(ex[0]).toMatchObject({ muscle: 'other', sets: 3, repMin: 12, repMax: 12 })
  })
  it('describes the new action', () => {
    expect(describeAction({ type: 'create_exercise', name: 'X', muscle: 'back' })).toContain('X')
  })
})

import { composeContext } from './ai'
import type { Session } from '../db/types'

describe('composeContext', () => {
  const day = 86400000
  const now = new Date(2026, 11, 21, 12).getTime()
  const sess = (id: number, daysAgo: number, w: number, reps: number): Session => ({
    id, status: 'done', startedAt: now - daysAgo * day, finishedAt: now - daysAgo * day + 3600000, notes: '', dayName: 'Push',
    exercises: [{ uid: 'u', exerciseId: 1, repMin: 8, repMax: 12, restSec: 90, sets: [{ weight: w, reps, type: 'normal', done: true }] }],
  })
  const ctx = composeContext({
    programs: [{ id: 1, name: 'P', order: 0, inRotation: true, days: [{ id: 'd', name: 'Push', exercises: [{ uid: 'a', exerciseId: 1 }] }] }],
    exercises: [{ id: 1, name: 'Жим', muscle: 'chest', equipment: 'barbell', notes: '', restSec: 90, sets: 3, repMin: 8, repMax: 12, weightStep: 2.5 }],
    sessions: [sess(1, 40, 60, 10), sess(2, 30, 60, 8), sess(3, 20, 60, 8), sess(4, 10, 60, 8), sess(5, 3, 60, 8)],
    body: [{ date: '2026-12-01', weight: 75, waist: 80 }],
    now,
  })
  it('contains program, trend with stall flag, weekly load, body', () => {
    expect(ctx).toContain('## Программы')
    expect(ctx).toContain('Push: Жим 3x8-12')
    expect(ctx).toContain('ПРОГРЕССА НЕТ')
    expect(ctx).toContain('## Нагрузка по неделям')
    expect(ctx).toContain('2026-12-01: 75')
    expect(ctx).toContain('талия 80')
  })
})
