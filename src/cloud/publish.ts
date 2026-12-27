import { db } from '../db/db'
import { getSettings } from '../db/settings'
import type { Session } from '../db/types'
import type { Photo } from '../lib/photo'
import { buildSummary } from '../lib/postSummary'
import { DAY } from '../lib/dates'
import { currentUserId, getCloud } from './cloud'
import { cloudEnabled } from './config'
import { enqueuePost, flushOutbox } from './outbox'
import { forget } from './remoteData'
import { POST_RETENTION_DAYS, postServer } from './social'

/** The post is still in the feed (older ones are deleted by the server) */
export const isPublished = (s: Session, now = Date.now()) => !!s.postId && now - (s.postedAt ?? 0) < POST_RETENTION_DAYS * DAY

/** Saves a post to the queue and starts sending. Resolves as soon as it is saved, the network is not awaited. */
export async function publishSession(session: Session, post: { title: string; notes: string; photos: Photo[] }) {
  const userId = await currentUserId()
  if (!userId) throw new Error('Сначала войдите в аккаунт')
  const [exercises, history] = await Promise.all([db.exercises.toArray(), db.sessions.where('status').equals('done').toArray()])
  await enqueuePost({
    userId,
    sessionId: session.id!,
    startedAt: session.startedAt,
    durationMin: Math.min(1440, Math.max(0, Math.round(((session.finishedAt ?? session.startedAt) - session.startedAt) / 60000))),
    title: post.title.trim().slice(0, 80) || 'Тренировка',
    notes: post.notes.trim().slice(0, 1000),
    summary: buildSummary(session, new Map(exercises.map((e) => [e.id!, e])), history),
    photos: post.photos,
  })
  void sendOutbox()
}

/** Setting "publish at once": without photos, and the personal note is left out because nobody has reread it. */
export async function autoPublish(sessionId: number) {
  const { publish } = await getSettings()
  if (!cloudEnabled || publish !== 'auto' || !getCloud().profile) return
  const s = await db.sessions.get(sessionId)
  if (s?.status === 'done' && s.exercises.length) await publishSession(s, { title: s.dayName ?? '', notes: '', photos: [] })
}

/** Sends what waits in the queue. Quiet: being offline is normal in a gym. */
export async function sendOutbox(retryFailed = false) {
  if (!cloudEnabled || navigator.onLine === false || !(await db.outbox.count())) return
  const userId = await currentUserId()
  if (userId && (await flushOutbox(postServer, userId, retryFailed))) forget('posts:')
}

/** Tries again whenever there is a chance that the network is back. */
export function watchOutbox() {
  const go = () => void sendOutbox().catch(() => undefined)
  const seen = () => document.visibilityState === 'visible' && go()
  go()
  window.addEventListener('online', go)
  document.addEventListener('visibilitychange', seen)
  return () => {
    window.removeEventListener('online', go)
    document.removeEventListener('visibilitychange', seen)
  }
}
