import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const server = vi.hoisted(() => ({ rows: new Map<string, unknown>(), log: [] as string[], fail: null as unknown }))
const me = vi.hoisted(() => ({ id: 'anna' as string | null }))
vi.mock('./config', () => ({ cloudEnabled: true }))
vi.mock('./cloud', () => ({ currentUserId: async () => me.id, getCloud: () => ({ profile: me.id ? {} : undefined }) }))
vi.mock('./remoteData', () => ({ forget: () => undefined }))
vi.mock('./social', () => ({
  saveTraining: async (id: string, t: unknown) => { server.log.push('save'); if (server.fail) throw server.fail; server.rows.set(id, t) },
  deleteTraining: async (id: string) => { server.log.push('delete'); if (server.fail) throw server.fail; server.rows.delete(id) },
}))
const store = new Map<string, string>()
vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) })

const { db } = await import('../db/db')
const { getSettings } = await import('../db/settings')
const { sendTraining, setSharing } = await import('./training')
const offline = new TypeError('Failed to fetch')
const addWorkout = () => db.sessions.add({ status: 'done', startedAt: Date.now(), notes: '', exercises: [] })

beforeEach(async () => {
  await Promise.all([db.sessions.clear(), db.kv.clear()])
  store.clear(); server.rows.clear(); server.log = []; server.fail = null; me.id = 'anna'
  await addWorkout()
})

describe('sharing the history', () => {
  it('nothing leaves the phone before the person agrees', async () => {
    await sendTraining()
    expect(server.log).toEqual([])
  })
  it('sends once, then only after a change', async () => {
    await setSharing(true)
    await sendTraining()
    expect(server.log).toEqual(['save'])
    await addWorkout()
    await sendTraining()
    expect(server.log).toEqual(['save', 'save'])
    expect(server.rows.get('anna')).toMatchObject({ overview: { workouts: 2 } })
  })
  it('switching off removes it, also later when there was no network', async () => {
    await setSharing(true)
    server.fail = offline
    await setSharing(false)
    expect(server.rows.size).toBe(1)
    server.fail = null
    await sendTraining()
    expect(server.rows.size).toBe(0)
    await sendTraining()
    expect(server.log).toEqual(['save', 'delete', 'delete'])
  })
  it('switched on without a network goes later', async () => {
    server.fail = offline
    await setSharing(true)
    server.fail = null
    await sendTraining()
    expect(server.rows.size).toBe(1)
  })
  it('a refusal is reported and the switch goes back', async () => {
    server.fail = { code: 'PGRST205', message: 'no table' }
    await expect(setSharing(true)).rejects.toMatchObject({ kind: 'setup' })
    expect((await getSettings()).shareTraining).toBeUndefined()
  })
  it('an empty phone does not wipe the history on the server', async () => {
    await setSharing(true)
    await db.sessions.clear()
    await sendTraining()
    expect(server.log).toEqual(['save'])
  })
  it('another person on the same phone sends their own', async () => {
    await setSharing(true)
    me.id = 'boris'
    await sendTraining()
    expect([...server.rows.keys()]).toEqual(['anna', 'boris'])
  })
})
