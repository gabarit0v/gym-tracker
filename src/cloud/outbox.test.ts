import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '../db/db'
import type { OutboxPost, Session } from '../db/types'
import type { Photo } from '../lib/photo'
import { enqueuePost, flushOutbox, type NewPost, type PostServer } from './outbox'

const ME = 'user-1'
const photo = (n: number): Photo => ({ data: new Uint8Array([n]).buffer, type: n % 2 ? 'image/webp' : 'image/jpeg' })
const draft = (sessionId: number, p: Partial<OutboxPost> = {}) => ({
  userId: ME, sessionId, startedAt: 1000 + sessionId, durationMin: 60, title: `T${sessionId}`, notes: '',
  summary: { v: 1 as const, volume: 1, sets: 1, exercises: [], records: [] }, photos: [], ...p,
})

/** Behaves like the real server: keeps rows, refuses copies. `fail` breaks a chosen call. */
class Fake implements PostServer {
  files = new Map<string, Photo>()
  posts = new Map<string, NewPost>()
  log: string[] = []
  fail: (call: string) => unknown = () => null
  private step(call: string) {
    this.log.push(call)
    const e = this.fail(call)
    if (e) throw e
  }
  async uploadPhoto(path: string, p: Photo) {
    this.step(`photo ${path.split('/')[2]}`)
    if (this.files.has(path)) throw { statusCode: '409', message: 'The resource already exists' }
    this.files.set(path, p)
  }
  async insertPost(p: NewPost) {
    this.step(`post ${p.title}`)
    if (this.posts.has(p.id)) throw { code: '23505', message: 'duplicate key' }
    this.posts.set(p.id, p)
  }
}
const offline = new TypeError('Failed to fetch')

beforeEach(async () => {
  await Promise.all([db.outbox.clear(), db.sessions.clear()])
  await db.sessions.bulkAdd([1, 2, 3].map((id): Session => ({ id, status: 'done', startedAt: 1000 + id, exercises: [], notes: '' })))
})

describe('outbox', () => {
  it('sends photos first, then the post, and marks the workout', async () => {
    const s = new Fake()
    const id = await enqueuePost(draft(1, { photos: [photo(1), photo(2)] }))
    expect(await flushOutbox(s, ME)).toBe(1)
    expect(s.log).toEqual(['photo 1.webp', 'photo 2.jpg', 'post T1'])
    expect(s.posts.get(id)).toMatchObject({ user_id: ME, photo_paths: [`${ME}/${id}/1.webp`, `${ME}/${id}/2.jpg`], started_at: new Date(1001).toISOString() })
    expect(await db.outbox.count()).toBe(0)
    expect(await db.sessions.get(1)).toMatchObject({ postId: id, postedAt: expect.any(Number) })
  })

  it('sends the visibility only when it is not for everybody, so that an older server still works', async () => {
    const s = new Fake()
    const [a, b] = [await enqueuePost(draft(1, { visibility: 'all' })), await enqueuePost(draft(2, { visibility: 'followers' }))]
    await flushOutbox(s, ME)
    expect(s.posts.get(a)).not.toHaveProperty('visibility')
    expect(s.posts.get(b)).toHaveProperty('visibility', 'followers')
  })

  it('a server without visibility refuses such a post, never shows it to everybody, and the rest goes on', async () => {
    const s = new Fake()
    const insert = s.insertPost.bind(s)
    s.insertPost = async (p) => { if (p.visibility) throw { code: 'PGRST204', message: "Could not find the 'visibility' column" }; await insert(p) }
    const id = await enqueuePost(draft(1, { visibility: 'followers' }))
    await enqueuePost(draft(2))
    expect(await flushOutbox(s, ME)).toBe(1)
    expect((await db.outbox.get(id))?.error).toContain('social.sql')
    expect(s.posts.has(id)).toBe(false)
  })

  it('takes a post that was added while another one is being sent', async () => {
    const s = new Fake()
    let open = () => {}
    const gate = new Promise<void>((r) => (open = r))
    const insert = s.insertPost.bind(s)
    s.insertPost = async (p) => { if (p.title === 'T1') await gate; await insert(p) }
    await enqueuePost(draft(1))
    const first = flushOutbox(s, ME)
    await new Promise((r) => setTimeout(r, 5))
    await enqueuePost(draft(2))
    const second = flushOutbox(s, ME)
    open()
    await Promise.all([first, second])
    expect(s.log).toEqual(['post T1', 'post T2'])
    expect(await db.outbox.count()).toBe(0)
  })

  it('without a network everything stays and goes later in the same order', async () => {
    const s = new Fake()
    await enqueuePost(draft(1))
    await new Promise((r) => setTimeout(r, 2))
    await enqueuePost(draft(2))
    s.fail = () => offline
    expect(await flushOutbox(s, ME)).toBe(0)
    expect(s.log).toEqual(['post T1']) // no point in trying the second one
    expect((await db.outbox.toArray()).every((p) => !p.error)).toBe(true)
    s.fail = () => null
    s.log = []
    expect(await flushOutbox(s, ME)).toBe(2)
    expect(s.log).toEqual(['post T1', 'post T2'])
  })

  it('continues after a break in the middle without copies', async () => {
    const s = new Fake()
    await enqueuePost(draft(1, { photos: [photo(1), photo(3)] }))
    s.fail = (c) => c === 'photo 2.webp' && offline
    await flushOutbox(s, ME)
    s.fail = () => null
    expect(await flushOutbox(s, ME)).toBe(1)
    expect([s.files.size, s.posts.size]).toEqual([2, 1])
  })

  it('the answer was lost but the post is there: counts as sent', async () => {
    const s = new Fake()
    const id = await enqueuePost(draft(1))
    s.posts.set(id, {} as NewPost)
    expect(await flushOutbox(s, ME)).toBe(1)
    expect(await db.outbox.count()).toBe(0)
  })

  it('a refused post does not block the others and waits for the person', async () => {
    const s = new Fake()
    const bad = await enqueuePost(draft(1))
    await new Promise((r) => setTimeout(r, 2))
    await enqueuePost(draft(2))
    s.fail = (c) => c === 'post T1' && { code: '42501', message: 'row-level security' }
    expect(await flushOutbox(s, ME)).toBe(1)
    expect(await db.outbox.get(bad)).toMatchObject({ error: 'Нет доступа' })
    s.log = []
    expect(await flushOutbox(s, ME)).toBe(0)
    expect(s.log).toEqual([])
    s.fail = () => null
    expect(await flushOutbox(s, ME, true)).toBe(1)
  })

  it('a server without the tables is not a refusal', async () => {
    const s = new Fake()
    const id = await enqueuePost(draft(1))
    s.fail = () => ({ code: 'PGRST205', message: 'Could not find the table' })
    await flushOutbox(s, ME)
    expect((await db.outbox.get(id))!.error).toBeUndefined()
  })

  it('a post of another person on the same phone is not sent under my name', async () => {
    const s = new Fake()
    await enqueuePost(draft(1, { userId: 'user-2' }))
    expect(await flushOutbox(s, ME)).toBe(0)
    expect(await db.outbox.count()).toBe(1)
  })

  it('two calls at once send one copy', async () => {
    const s = new Fake()
    await enqueuePost(draft(1))
    await Promise.all([flushOutbox(s, ME), flushOutbox(s, ME)])
    expect(s.log).toEqual(['post T1'])
  })

  it('does not mark a different workout that got the same number from a backup', async () => {
    const s = new Fake()
    await enqueuePost(draft(1))
    await db.sessions.put({ id: 1, status: 'done', startedAt: 5, exercises: [], notes: '' })
    await flushOutbox(s, ME)
    expect((await db.sessions.get(1))!.postId).toBeUndefined()
  })
})
