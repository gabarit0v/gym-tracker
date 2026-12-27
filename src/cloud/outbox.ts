import { db } from '../db/db'
import type { OutboxPost } from '../db/types'
import { photoExt, type Photo } from '../lib/photo'
import { CloudError, toCloudError } from './errors'

export interface NewPost {
  id: string
  user_id: string
  started_at: string
  duration_min: number
  title: string
  notes: string
  summary: unknown
  photo_paths: string[]
  /** left out for "everybody": that is what the server assumes, also one that does not know this column yet */
  visibility?: 'followers'
}

/** The part of the server publishing needs. Real one: cloud/social.ts, tests use a fake. */
export interface PostServer {
  uploadPhoto(path: string, photo: Photo): Promise<void>
  insertPost(post: NewPost): Promise<void>
}

export const photoPath = (userId: string, postId: string, i: number, p: Photo) => `${userId}/${postId}/${i + 1}.${photoExt(p)}`

/** Puts a post in the queue. Works without a network; the workout itself is already saved. */
export async function enqueuePost(post: Omit<OutboxPost, 'id' | 'createdAt'>): Promise<string> {
  const id = crypto.randomUUID()
  await db.outbox.add({ ...post, id, createdAt: Date.now() })
  return id
}

let running: Promise<number> | null = null
let again: { userId: string; retryFailed: boolean } | null = null

/**
 * Sends everything that waits, oldest first. Returns how many posts were published. Never throws.
 * Sending again after a break is safe: the id of a post is made on the phone, so the server
 * refuses a second copy, and that refusal means "already there".
 */
export function flushOutbox(server: PostServer, userId: string, retryFailed = false): Promise<number> {
  if (running) {
    // called while a request hangs: a post may have been added or the network may be back, so go through the queue once more
    again = { userId, retryFailed: retryFailed || !!again?.retryFailed }
    return running
  }
  const work = async () => {
    let sent = await flush(server, userId, retryFailed)
    while (again) {
      const next = again
      again = null
      sent += await flush(server, next.userId, next.retryFailed)
    }
    return sent
  }
  return (running = work().finally(() => {
    running = null
  }))
}

const okIfThere = (e: unknown) => {
  const err = toCloudError(e)
  if (err.kind !== 'taken') throw err
}

async function flush(server: PostServer, userId: string, retryFailed: boolean): Promise<number> {
  let sent = 0
  for (const post of await db.outbox.orderBy('createdAt').toArray()) {
    // written under another login on the same phone: waits for that person
    if (post.userId !== userId || (post.error && !retryFailed)) continue
    try {
      // photos first, so that nobody sees a post with holes instead of photos
      const paths = post.photos.map((p, i) => photoPath(userId, post.id, i, p))
      for (const [i, p] of post.photos.entries()) await server.uploadPhoto(paths[i], p).catch(okIfThere)
      await server
        .insertPost({
          id: post.id, user_id: userId, started_at: new Date(post.startedAt).toISOString(), duration_min: post.durationMin,
          title: post.title, notes: post.notes, summary: post.summary, photo_paths: paths,
          ...(post.visibility === 'followers' ? { visibility: post.visibility } : {}),
        })
        .catch(okIfThere)
      await db.transaction('rw', [db.outbox, db.sessions], async () => {
        await db.outbox.delete(post.id)
        const s = await db.sessions.get(post.sessionId)
        // a restored backup may have put another workout under this number
        if (s?.startedAt === post.startedAt) await db.sessions.update(post.sessionId, { postId: post.id, postedAt: Date.now() })
      })
      sent++
    } catch (e) {
      const err = e instanceof CloudError ? e : toCloudError(e)
      if (err.kind === 'offline' || err.kind === 'setup' || err.kind === 'login') break // the rest would fail the same way
      await db.outbox.update(post.id, { error: err.message })
    }
  }
  return sent
}
