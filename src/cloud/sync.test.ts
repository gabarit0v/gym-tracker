import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '../db/db'
import { markAllForPublishing, nameKey, syncExercises, type Remote, type RemoteExercise } from './sync'

function fakeRemote(initial: RemoteExercise[] = []): Remote & { rows: RemoteExercise[] } {
  const rows = [...initial]
  let n = 100
  return {
    rows,
    list: async () => rows.map((r) => ({ ...r })),
    insert: async (e) => {
      if (rows.some((r) => nameKey(r.name) === nameKey(e.name))) throw new Error('duplicate')
      const row = { ...e, id: `r${n++}` }
      rows.push(row)
      return row
    },
    update: async (id, patch) => void Object.assign(rows.find((r) => r.id === id)!, patch),
    remove: async (id) => void rows.splice(rows.findIndex((r) => r.id === id), 1),
  }
}
const row = (id: string, name: string, extra: Partial<RemoteExercise> = {}): RemoteExercise => ({ id, name, muscle: 'chest', equipment: 'barbell', notes: '', sets: 3, rep_min: 6, rep_max: 10, rest_sec: 120, weight_step: 2.5, ...extra })
const local = (name: string, extra = {}) => ({ name, muscle: 'back' as const, equipment: 'cable' as const, notes: 'my', restSec: 90, sets: 4, repMin: 8, repMax: 12, weightStep: 5, ...extra })

beforeEach(async () => {
  await db.exercises.clear()
})

describe('nameKey', () => {
  it('ignores case, ё and extra spaces', () => {
    expect(nameKey('  Жим  лёжа ')).toBe(nameKey('жим лежа'))
  })
})

describe('syncExercises', () => {
  it('unlinks local copies of exercises the owner deleted', async () => {
    await db.exercises.add(local('Удалённое', { sharedId: 'gone' }))
    await syncExercises(fakeRemote(), 'admin')
    const [e] = await db.exercises.toArray()
    expect(e.sharedId).toBeUndefined()
    expect(e.name).toBe('Удалённое')
  })
  it('pulls new shared exercises with their defaults', async () => {
    const remote = fakeRemote([row('a', 'Жим')])
    const r = await syncExercises(remote, 'admin')
    expect(r).toEqual({ added: 1, linked: 0, pushed: 0 })
    expect(await db.exercises.toArray()).toMatchObject([{ name: 'Жим', sharedId: 'a', repMin: 6, repMax: 10, restSec: 120 }])
  })
  it('links a local exercise with the same name without touching personal settings', async () => {
    await db.exercises.add(local('жим'))
    const r = await syncExercises(fakeRemote([row('a', 'Жим')]), 'admin')
    expect(r.linked).toBe(1)
    const [e] = await db.exercises.toArray()
    expect(e).toMatchObject({ sharedId: 'a', sets: 4, notes: 'my', restSec: 90 })
  })
  it('updates name/muscle/equipment from the owner but keeps personal values', async () => {
    await db.exercises.add(local('Старое', { sharedId: 'a' }))
    await syncExercises(fakeRemote([row('a', 'Новое', { muscle: 'chest', equipment: 'machine' })]), 'admin')
    const [e] = await db.exercises.toArray()
    expect(e).toMatchObject({ name: 'Новое', muscle: 'chest', equipment: 'machine', sets: 4, notes: 'my' })
  })
  it('publishes pending exercises and links them', async () => {
    await db.exercises.add(local('Моё', { pendingShare: true }))
    const remote = fakeRemote()
    const r = await syncExercises(remote, 'admin')
    expect(r.pushed).toBe(1)
    expect(remote.rows[0].name).toBe('Моё')
    expect(await db.exercises.toArray()).toMatchObject([{ sharedId: remote.rows[0].id, pendingShare: false }])
  })
  it('a member receives exercises but publishes nothing', async () => {
    await db.exercises.add(local('Моё', { pendingShare: true }))
    const remote = fakeRemote([row('a', 'Жим')])
    expect(await syncExercises(remote, 'member')).toEqual({ added: 1, linked: 0, pushed: 0 })
    expect(remote.rows).toHaveLength(1)
  })
  it('does not publish without a role', async () => {
    await db.exercises.add(local('Моё', { pendingShare: true }))
    const remote = fakeRemote()
    expect((await syncExercises(remote, null)).pushed).toBe(0)
    expect(remote.rows).toHaveLength(0)
  })
  it('markAllForPublishing skips linked ones, second sync does not duplicate', async () => {
    await db.exercises.bulkAdd([local('A'), local('B', { sharedId: 'x' })])
    expect(await markAllForPublishing()).toBe(1)
    const remote = fakeRemote([row('x', 'B')])
    await syncExercises(remote, 'owner')
    await syncExercises(remote, 'owner')
    expect(remote.rows.map((r) => r.name).sort()).toEqual(['A', 'B'])
  })
})
