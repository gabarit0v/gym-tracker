import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from './db'
import type { Exercise, Session } from './types'
import { beginFinishing, completeWorkout, discardWorkout, getActiveSession, getFinishing, saveFinishing, startWorkout } from './workout'

const ex = (id: number): Exercise => ({ id, name: `E${id}`, muscle: 'chest', equipment: 'barbell', notes: '', restSec: 90, sets: 2, repMin: 8, repMax: 12, weightStep: 2.5 })
const day = [{ uid: 'a', exerciseId: 1 }, { uid: 'b', exerciseId: 2 }]
const start = async () => {
  const id = await startWorkout(1, 'd1')
  return (await db.sessions.get(id))!
}
const tick = (s: Session): Session => ({ ...s, exercises: s.exercises.map((e, i) => (i ? e : { ...e, sets: e.sets.map((x, k) => ({ ...x, weight: 50, done: k === 0 })) })) })

beforeEach(async () => {
  await Promise.all([db.sessions.clear(), db.programs.clear(), db.exercises.clear(), db.kv.clear()])
  await db.exercises.bulkAdd([ex(1), ex(2)])
  await db.programs.add({ id: 1, name: 'P', order: 0, inRotation: true, days: [{ id: 'd1', name: 'D1', exercises: day }, { id: 'd2', name: 'D2', exercises: day }] })
})

describe('starting a workout', () => {
  it('takes the weights of every exercise from its own last workout', async () => {
    const sets = (weight: number) => [{ weight, reps: 9, type: 'normal' as const, done: true }, { weight, reps: 9, type: 'normal' as const, done: true }]
    const old = (startedAt: number, exerciseId: number, w: number): Session => ({ status: 'done', startedAt, notes: '', exercises: [{ uid: 'x', exerciseId, repMin: 8, repMax: 12, restSec: 90, sets: sets(w) }] })
    await db.sessions.bulkAdd([old(3000, 1, 60), old(1000, 1, 40), old(2000, 2, 20)])
    expect((await start()).exercises.map((e) => e.prev?.map((p) => p.weight))).toEqual([[60, 60], [20, 20]])
  })
})

describe('saving a workout', () => {
  it('keeps only sets that were done, the chosen time and visibility', async () => {
    const s = await start()
    const f = await beginFinishing(s.id!, s.startedAt + 3600000)
    expect(f).toMatchObject({ visibility: 'all', countDay: true, updateProgram: false, photos: [] })
    await completeWorkout(tick(s), { ...f, visibility: 'followers' })
    const saved = (await db.sessions.get(s.id!))!
    expect(saved).toMatchObject({ status: 'done', finishedAt: s.startedAt + 3600000, visibility: 'followers', dayId: 'd1' })
    expect(saved.exercises.map((e) => e.sets.length)).toEqual([1])
    expect(await getFinishing(s.id!)).toBeUndefined()
    expect((await db.programs.get(1))!.days[0].exercises).toEqual(day)
  })
  it('does not count as a day of the program when asked', async () => {
    const s = await start()
    await completeWorkout(tick(s), { ...(await beginFinishing(s.id!)), countDay: false })
    expect((await db.sessions.get(s.id!))!.dayId).toBeUndefined()
  })
  it('changes only its own day of the program', async () => {
    const s = await start()
    await completeWorkout(tick(s), await beginFinishing(s.id!), [day[1]])
    expect((await db.programs.get(1))!.days.map((d) => d.exercises)).toEqual([[day[1]], day])
  })
  it('coming back to the workout keeps the choices and moves the end', async () => {
    const s = await start()
    const f = await beginFinishing(s.id!, 1000)
    await saveFinishing({ ...f, visibility: 'me', photos: [{ data: new Uint8Array([1]).buffer, type: 'image/webp' }] })
    expect(await beginFinishing(s.id!, 2000)).toMatchObject({ visibility: 'me', finishedAt: 2000, photos: [{ type: 'image/webp' }] })
  })
  it('a deleted workout leaves nothing for the next one', async () => {
    const s = await start()
    await saveFinishing({ ...(await beginFinishing(s.id!)), visibility: 'me' })
    await discardWorkout(s.id!)
    expect(await getActiveSession()).toBeUndefined()
    expect(await beginFinishing((await start()).id!)).toMatchObject({ visibility: 'all' })
  })
})
