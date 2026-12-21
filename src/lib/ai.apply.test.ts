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
