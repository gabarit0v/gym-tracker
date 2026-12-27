import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CopyInfo, NewCopy } from './backupServer'

const server = vi.hoisted(() => ({ rows: [] as (CopyInfo & { payload: string })[], fail: null as unknown, puts: 0 }))
const me = vi.hoisted(() => ({ id: 'anna' as string | null }))
vi.mock('./config', () => ({ cloudEnabled: true }))
vi.mock('./cloud', () => ({ currentUserId: async () => me.id }))
vi.mock('./backupServer', () => {
  const go = async <T>(f: () => T) => { if (server.fail) throw server.fail; return f() }
  let n = 0
  return {
    MAX_SIZE: 5 * 1024 * 1024,
    listCopies: () => go(() => server.rows.map(({ payload: _, ...c }) => c)),
    loadCopy: (id: string) => go(() => server.rows.find((c) => c.id === id)?.payload ?? null),
    putCopy: (c: NewCopy) => go(() => {
      server.puts++
      // like supabase/backups.sql: one per day, the last 3
      server.rows = [{ ...c, id: String(++n), updated_at: new Date().toISOString(), size: c.payload.length }, ...server.rows.filter((x) => x.day !== c.day)].slice(0, 3)
    }),
    deleteCopies: (_: string, onlyOpen: boolean) => go(() => void (server.rows = onlyOpen ? server.rows.filter((c) => c.crypto) : [])),
  }
})
// the real number of rounds would make every test slow
vi.mock('../lib/vault', async (load) => {
  const real = await load<typeof import('../lib/vault')>()
  return { ...real, makeKey: (p: string, i = { salt: real.toBase64(crypto.getRandomValues(new Uint8Array(16))), rounds: 1000 }) => real.makeKey(p, i) }
})

const { db } = await import('../db/db')
const { getSettings, updateSettings } = await import('../db/settings')
const b = await import('./backup')
const { WrongPassword } = await import('../lib/vault')
const offline = new TypeError('Failed to fetch')
const MIN = 60_000
const add = (n = 1) => db.sessions.bulkAdd(Array.from({ length: n }, (_, i) => ({ status: 'done' as const, startedAt: i + 1, notes: 'Тяжело 💪', exercises: [] })))
const state = async () => (await db.kv.get('cloudBackup'))?.value as Awaited<ReturnType<typeof b.saveNow>>
const patch = async (p: object) => db.kv.put({ key: 'cloudBackup', value: { ...(await state()), ...p } })
const newPhone = async () => { await Promise.all([db.sessions.clear(), db.programs.clear(), db.body.clear(), db.kv.clear()]) }

beforeEach(async () => {
  await newPhone()
  Object.assign(server, { rows: [], fail: null, puts: 0 })
  me.id = 'anna'
  await add(10)
})

describe('when a copy is made', () => {
  it('never before the person switches it on', async () => {
    await b.backupSoon()
    await b.runBackup()
    expect(server.puts).toBe(0)
  })
  it('shortly after a workout, but not more often than every 5 minutes', () => {
    const now = 100 * MIN
    const s = { userId: 'a', on: true, lastAt: now, triedAt: now - 10 * MIN }
    expect(b.backupDelay({ ...s, dirtyAt: now }, now)).toBe(15_000)
    expect(b.backupDelay({ ...s, dirtyAt: now - 15_000 }, now)).toBe(0)
    expect(b.backupDelay({ ...s, dirtyAt: now, triedAt: now - MIN }, now)).toBe(4 * MIN)
    expect(b.backupDelay(s, now)).toBeNull()
    expect(b.backupDelay({ ...s, lastAt: now - 1441 * MIN }, now)).toBe(0) // once a day in any case
    expect(b.backupDelay({ ...s, on: false, dirtyAt: 1 }, now)).toBeNull()
    expect(b.backupDelay({ ...s, dirtyAt: 1, problem: { kind: 'shrunk', text: '' } }, now)).toBeNull()
  })
  it('is not sent again when nothing has changed', async () => {
    await b.turnOn()
    await patch({ dirtyAt: 1, triedAt: 0 })
    await b.runBackup()
    expect(server.puts).toBe(1)
    expect((await state()).dirtyAt).toBeUndefined()
    await add()
    await patch({ dirtyAt: 1, triedAt: 0 })
    await b.runBackup()
    expect(server.puts).toBe(2)
  })
  it('waits for the network and goes later', async () => {
    server.fail = offline
    expect(await b.turnOn()).toMatchObject({ on: true })
    expect(b.isFresh(await state())).toBe(false)
    server.fail = null
    await patch({ dirtyAt: 1, triedAt: 0 })
    await b.runBackup()
    expect(server.rows).toHaveLength(1)
    expect(b.isFresh(await state())).toBe(true)
  })
  it('stays off with an explanation when the server is not set up', async () => {
    server.fail = { code: 'PGRST205', message: 'no table' }
    await expect(b.turnOn()).rejects.toMatchObject({ kind: 'setup' })
    expect(await state()).toBeUndefined()
  })
  it('another person on the same phone starts from scratch', async () => {
    await b.turnOn()
    me.id = 'boris'
    await b.runBackup()
    expect(server.puts).toBe(1)
  })
})

describe('the contents', () => {
  it('come back completely on a new phone, without the AI key', async () => {
    await updateSettings({ barWeight: 15, ai: { ...(await getSettings()).ai, apiKey: 'secret-key' } })
    await db.body.add({ date: '2026-05-01', weight: 80 })
    const before = await db.sessions.toArray()
    await b.turnOn()
    await newPhone()
    await b.restoreCopy((await b.myCopies())[0])
    expect(await db.sessions.toArray()).toEqual(before)
    expect(await db.body.count()).toBe(1)
    expect(await getSettings()).toMatchObject({ barWeight: 15, ai: { apiKey: '' } })
    expect(await state()).toMatchObject({ on: true }) // the new phone goes on
  })
  it('a phone that lost its data asks before replacing a good copy', async () => {
    await b.turnOn()
    await db.sessions.clear()
    await add(2)
    await patch({ dirtyAt: 1, triedAt: 0 })
    await b.runBackup()
    expect(server.rows[0].workouts).toBe(10)
    expect((await state()).problem?.kind).toBe('shrunk')
    expect((await b.saveNow()).problem?.kind).toBe('shrunk')
    expect((await b.saveNow(true)).problem).toBeUndefined()
    expect(server.rows[0].workouts).toBe(2)
  })
  it('an empty phone sends nothing by itself', async () => {
    await db.sessions.clear()
    await patch({ userId: 'anna', on: true, dirtyAt: 1 })
    await b.runBackup()
    expect(server.puts).toBe(0)
  })
  it('a copy from a newer app is refused and nothing is lost', async () => {
    await b.turnOn()
    const { pack } = await import('../lib/vault')
    server.rows[0].payload = (await pack(JSON.stringify({ app: 'gym-tracker', version: 99, sessions: [] }))).payload
    await expect(b.restoreCopy(server.rows[0])).rejects.toThrow(/новой версией/)
    expect(await db.sessions.count()).toBe(10)
  })
})

describe('encryption', () => {
  const protect = async () => { await b.turnOn(); await b.encryptWith('long password'); await b.saveNow() }
  it('replaces the open copies, and the password is stored nowhere', async () => {
    await b.turnOn()
    server.rows.push({ ...server.rows[0], id: 'old', day: '2020-01-01' })
    await b.encryptWith('long password')
    await b.saveNow()
    expect(server.rows).toHaveLength(1)
    expect(server.rows[0].crypto).not.toBeNull()
    expect(JSON.stringify([server.rows, await db.kv.toArray()])).not.toContain('long password')
  })
  it('keeps the open copies while the encrypted one has not arrived', async () => {
    await b.turnOn()
    await b.encryptWith('long password')
    server.fail = offline
    await expect(b.saveNow()).rejects.toMatchObject({ kind: 'offline' })
    expect(server.rows).toHaveLength(1)
  })
  it('a new phone needs the password; a wrong one changes nothing', async () => {
    await protect()
    await newPhone()
    await add(1)
    const copy = (await b.myCopies())[0]
    expect(await b.canOpen(copy)).toBe(false)
    await expect(b.restoreCopy(copy)).rejects.toThrow(WrongPassword)
    await expect(b.restoreCopy(copy, 'wrong')).rejects.toThrow(WrongPassword)
    expect(await db.sessions.count()).toBe(1)
    await b.restoreCopy(copy, 'long password')
    expect(await db.sessions.count()).toBe(10)
    // and goes on encrypting with the same password
    expect((await b.saveNow()).problem).toBeUndefined()
    expect(server.rows[0].crypto?.salt).toBe(copy.crypto!.salt)
  })
  it('a second phone does not send an open copy over encrypted ones', async () => {
    await protect()
    await db.kv.clear()
    expect((await b.turnOn()).problem?.kind).toBe('locked')
    expect(server.rows[0].crypto).not.toBeNull()
    await expect(b.unlockWith('wrong')).rejects.toThrow(WrongPassword)
    await b.unlockWith('long password')
    expect((await b.saveNow()).problem).toBeUndefined()
    expect(server.rows[0].crypto).not.toBeNull()
  })
  it('can be switched off, and all copies can be deleted', async () => {
    await protect()
    await b.stopEncrypting()
    await b.saveNow()
    expect(server.rows[0].crypto).toBeNull()
    await b.deleteAllCopies()
    expect(server.rows).toEqual([])
    expect((await state()).on).toBe(false)
  })
})
