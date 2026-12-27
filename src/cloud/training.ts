import { db } from '../db/db'
import { getSettings, updateSettings } from '../db/settings'
import { buildTraining } from '../lib/training'
import { currentUserId, getCloud } from './cloud'
import { cloudEnabled } from './config'
import { toCloudError } from './errors'
import { forget } from './remoteData'
import { deleteTraining, saveTraining } from './social'

// Shows the whole training history in the profile, only after the person agreed (Settings.shareTraining).
// It is sent again only when something has changed: what was sent last is remembered by its fingerprint.
const KEY = 'gym-training'
interface Sent {
  userId: string
  hash: string
}
const read = (): Sent | null => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null') as Sent | null
  } catch {
    return null
  }
}

export const buildMyTraining = async (withHidden = false) => {
  const [sessions, exercises, programs] = await Promise.all([db.sessions.where('status').equals('done').toArray(), db.exercises.toArray(), db.programs.toArray()])
  return buildTraining(sessions, exercises, programs, withHidden)
}

const fingerprint = async (x: unknown) => {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(x)))
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

async function send() {
  const { shareTraining } = await getSettings()
  if (!cloudEnabled || !getCloud().profile) return
  const userId = await currentUserId()
  if (!userId) return
  const sent = read()?.userId === userId ? read() : null
  if (shareTraining) {
    const data = await buildMyTraining()
    // a new or emptied phone must not wipe what friends see
    if (!data.overview.workouts && !(await db.sessions.filter((s) => s.status === 'done' && !s.isDemo).count())) return
    const hash = await fingerprint(data)
    if (hash === sent?.hash) return
    await saveTraining(userId, data)
    localStorage.setItem(KEY, JSON.stringify({ userId, hash } satisfies Sent))
  } else {
    // switched off, maybe without a network: remove it as soon as possible
    if (shareTraining === undefined || !sent) return
    await deleteTraining(userId)
    localStorage.removeItem(KEY)
  }
  forget('training:')
}

// one at a time and in order, so that "off" can never be overtaken by an older "on"
let last: Promise<void> = Promise.resolve()
export const sendTraining = () => (last = last.catch(() => undefined).then(send))

/** Turns sharing on or off. Without a network the choice is kept and carried out later. */
export async function setSharing(on: boolean) {
  const before = (await getSettings()).shareTraining
  const userId = await currentUserId()
  await updateSettings({ shareTraining: on })
  // an empty fingerprint: "something may be on the server", so that switching off always cleans it
  if (userId && before !== undefined) localStorage.setItem(KEY, JSON.stringify({ userId, hash: '' } satisfies Sent))
  try {
    await sendTraining()
  } catch (e) {
    const err = toCloudError(e)
    if (err.kind === 'offline') return
    await updateSettings({ shareTraining: before })
    throw err
  }
}

/** Keeps the profile up to date: on start, when the app is opened again and when the network is back. */
export function watchTraining() {
  const go = () => void sendTraining().catch(() => undefined)
  const seen = () => document.visibilityState === 'visible' && go()
  const t = setTimeout(go, 3000) // the first screen comes first
  window.addEventListener('online', go)
  document.addEventListener('visibilitychange', seen)
  return () => {
    clearTimeout(t)
    window.removeEventListener('online', go)
    document.removeEventListener('visibilitychange', seen)
  }
}
