import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { expect, it } from 'vitest'
import { GymDB } from './db'

it('data of the previous version survives the update that adds the queue', async () => {
  const old = new Dexie('upgrade-test')
  old.version(1).stores({ exercises: '++id, name, muscle', programs: '++id, order', sessions: '++id, status, startedAt, programId', body: '++id, date', kv: 'key' })
  old.version(2).stores({ exercises: '++id, name, muscle, sharedId' })
  const session = { id: 7, status: 'active', startedAt: 5, exercises: [], notes: 'идёт' }
  await old.table('sessions').add(session)
  await old.table('exercises').add({ id: 3, name: 'Жим', sharedId: 'x' })
  await old.table('kv').add({ key: 'settings', value: { barWeight: 15 } })
  old.close()

  const db = new GymDB('upgrade-test')
  expect(await db.sessions.toArray()).toEqual([session])
  expect(await db.exercises.where('sharedId').equals('x').count()).toBe(1)
  expect((await db.kv.get('settings'))?.value).toEqual({ barWeight: 15 })
  expect(await db.outbox.count()).toBe(0)
  expect(db.verno).toBe(3)
  db.close()
})
