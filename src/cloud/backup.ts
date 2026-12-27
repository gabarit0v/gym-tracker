import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { BACKUP_VERSION, collectBackup, importJSON } from '../db/backup'
import { DAY, dayKey } from '../lib/dates'
import { makeKey, pack, unpack, WrongPassword, type VaultKey } from '../lib/vault'
import { deleteCopies, listCopies, loadCopy, MAX_SIZE, putCopy, type CopyInfo } from './backupServer'
import { currentUserId } from './cloud'
import { cloudEnabled } from './config'
import { CloudError, toCloudError } from './errors'

// Private copy of the phone in the cloud. Off until the person switches it on.
// Its settings live beside the ordinary ones, so that restoring a copy does not change them.
const STATE = 'cloudBackup'
const KEY = 'backupKey'
const MINUTE = 60_000
const AFTER_WORKOUT = 15_000
const PAUSE = 5 * MINUTE

export interface BackupState {
  userId: string
  on: boolean
  /** true/false = chosen on this phone, undefined = never touched */
  encrypted?: boolean
  /** something changed since then, a copy is due */
  dirtyAt?: number
  triedAt?: number
  /** the server had everything at this moment */
  lastAt?: number
  uploadedAt?: number
  workouts?: number
  hash?: string
  /** shrunk, locked: waits for the person. failed: tries again by itself */
  problem?: { kind: 'shrunk' | 'locked' | 'failed'; text: string }
}

const read = async (userId: string | null): Promise<BackupState | undefined> => {
  const s = (await db.kv.get(STATE))?.value as BackupState | undefined
  return s && s.userId === userId ? s : undefined
}
const write = async (userId: string, patch: Partial<BackupState>) => {
  await db.transaction('rw', db.kv, async () => {
    const cur = (await read(userId)) ?? { userId, on: false }
    await db.kv.put({ key: STATE, value: { ...cur, ...patch } })
  })
}
const myKey = async (userId: string) => {
  const k = (await db.kv.get(KEY))?.value as (VaultKey & { userId: string }) | undefined
  return k?.userId === userId ? k : undefined
}
const keepKey = (userId: string, k: VaultKey) => db.kv.put({ key: KEY, value: { ...k, userId } })

/** undefined = still reading, null = not decided on this phone */
export const useBackupState = () => useLiveQuery(async () => (await read(await currentUserId())) ?? null, [])

/** The cloud has a copy that is not older than two weeks, so the reminder to download a file is not needed */
export const isFresh = (s: BackupState | null | undefined, now = Date.now()) => !!s?.on && !!s.lastAt && now - s.lastAt < 14 * DAY

/** How long to wait until the next automatic copy; null = nothing to do */
export function backupDelay(s: BackupState | undefined, now: number): number | null {
  if (!s?.on || s.problem?.kind === 'shrunk' || s.problem?.kind === 'locked') return null
  const after = (s.triedAt ?? 0) + PAUSE
  if (s.dirtyAt) return Math.max(0, s.dirtyAt + AFTER_WORKOUT - now, after - now)
  // once a day also without workouts: programs, body weight and settings change too
  return !s.lastAt || now - s.lastAt > DAY ? Math.max(0, after - now) : null
}

/** A phone that has lost its data must not replace good copies by itself */
export const hasShrunk = (saved: number, mine: number) => saved > 0 && mine < saved / 2

const fingerprint = async (text: string) => {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')
}

async function save(userId: string, o: { manual?: boolean; force?: boolean }) {
  const s = await read(userId)
  if (!s?.on && !o.manual) return
  const data = await collectBackup()
  const workouts = data.sessions.filter((x) => x.status === 'done' && !x.isDemo).length
  if (!workouts && !o.manual) return
  // what changes by itself does not count as a change
  const hash = await fingerprint(JSON.stringify({ ...data, exportedAt: '', settings: { ...data.settings, lastBackupAt: 0 }, encrypted: !!s?.encrypted }))
  const now = Date.now()
  if (!o.manual && hash === s?.hash && s.uploadedAt && now - s.uploadedAt < 7 * DAY) return write(userId, { dirtyAt: undefined, lastAt: now, problem: undefined })

  const copies = await listCopies(userId)
  if (copies[0] && !o.force && hasShrunk(copies[0].workouts, workouts))
    return write(userId, { problem: { kind: 'shrunk', text: `На телефоне тренировок: ${workouts}, а в последней копии: ${copies[0].workouts}` } })
  // encrypted on another phone: an open copy from here would undo that
  if (copies[0]?.crypto && s?.encrypted === undefined) return write(userId, { problem: { kind: 'locked', text: 'Копии зашифрованы, требуется пароль резервной копии' } })
  const key = s?.encrypted ? await myKey(userId) : undefined
  if (s?.encrypted && !key) return write(userId, { encrypted: undefined, problem: { kind: 'locked', text: 'Требуется пароль резервной копии' } })

  const { payload, crypto } = await pack(JSON.stringify(data), key)
  if (payload.length > MAX_SIZE) throw new CloudError('refused', 'Размер копии превышает 5 МБ, сохранить её в облаке нельзя. Скачайте резервную копию файлом')
  await putCopy({ user_id: userId, day: dayKey(now), version: BACKUP_VERSION, workouts, crypto, payload })
  // the open copies are not needed once there is an encrypted one
  if (crypto && copies.some((c) => !c.crypto)) await deleteCopies(userId, true)
  // a workout finished while this copy was on its way still counts as a change
  const dirtyAt = (await read(userId))?.dirtyAt
  await write(userId, { on: s?.on ?? false, hash, workouts, lastAt: now, uploadedAt: now, triedAt: now, problem: undefined, dirtyAt: dirtyAt && dirtyAt > now ? dirtyAt : undefined })
}

const explain = (e: unknown) => {
  const err = toCloudError(e)
  return err.kind === 'setup' ? new CloudError('setup', 'Облачное копирование ещё не настроено на сервере: владельцу необходимо выполнить пункт 7 из SETUP.md') : err
}
// one at a time
let last: Promise<unknown> = Promise.resolve()
const inLine = <T>(f: () => Promise<T>): Promise<T> => {
  const p = last.catch(() => undefined).then(f)
  last = p
  return p
}

async function me() {
  const id = cloudEnabled ? await currentUserId() : null
  if (!id) throw new CloudError('login', 'Необходимо войти в аккаунт')
  return id
}

/** Button "Сохранить сейчас". Resolves to the state afterwards: a problem may need an answer. */
export const saveNow = (force = false) =>
  inLine(async () => {
    const id = await me()
    try {
      await save(id, { manual: true, force })
    } catch (e) {
      throw explain(e)
    }
    return (await read(id))!
  })

async function auto() {
  const id = cloudEnabled ? await currentUserId() : null
  if (!id || navigator.onLine === false || backupDelay(await read(id), Date.now()) !== 0) return
  try {
    await save(id, {})
    await write(id, { triedAt: Date.now() })
  } catch (e) {
    const err = explain(e)
    // no network is normal in a gym, it simply waits; anything else is shown
    await write(id, err.kind === 'offline' ? { triedAt: Date.now() } : { triedAt: Date.now(), problem: { kind: 'failed', text: err.message } })
  }
}

let timer: ReturnType<typeof setTimeout> | undefined
/** Makes a copy when it is due, otherwise sets the clock. The phone may sleep meanwhile: it is asked again when the app opens. */
export async function runBackup(): Promise<void> {
  clearTimeout(timer)
  await inLine(auto)
  const id = cloudEnabled ? await currentUserId() : null
  // without a network the event "online" starts it again
  const wait = id && navigator.onLine !== false ? backupDelay(await read(id), Date.now()) : null
  clearTimeout(timer)
  if (wait !== null) timer = setTimeout(() => void runBackup().catch(() => undefined), Math.max(wait, 1000))
}

/** Called when a workout is finished. Never in the way: only marks that a copy is due. */
export async function backupSoon() {
  const id = cloudEnabled ? await currentUserId() : null
  if (!id || !(await read(id))?.on) return
  await write(id, { dirtyAt: Date.now() })
  await runBackup()
}

export function watchBackup() {
  const go = () => void runBackup().catch(() => undefined)
  const seen = () => document.visibilityState === 'visible' && go()
  const t = setTimeout(go, 5000) // the first screen comes first
  window.addEventListener('online', go)
  document.addEventListener('visibilitychange', seen)
  return () => {
    clearTimeout(t)
    clearTimeout(timer)
    window.removeEventListener('online', go)
    document.removeEventListener('visibilitychange', seen)
  }
}

// ---------- switches ----------
export const myCopies = async () => listCopies(await me())

/** Switches on and makes the first copy at once. Without a network it is made later. */
export const turnOn = () =>
  inLine(async () => {
    const id = await me()
    const before = await read(id)
    await write(id, { on: true, dirtyAt: Date.now() })
    try {
      await save(id, { manual: true })
    } catch (e) {
      const err = explain(e)
      if (err.kind !== 'offline') {
        await (before ? write(id, before) : db.kv.delete(STATE))
        throw err
      }
    }
    return (await read(id))!
  })
/** "Не сейчас" is remembered as well, so the question is asked once. The copies stay in the cloud. */
export const turnOff = async () => write(await me(), { on: false, dirtyAt: undefined, problem: undefined })

/** Encrypts from now on. The open copies are deleted after the first encrypted one has arrived. */
export async function encryptWith(password: string) {
  const id = await me()
  const key = await makeKey(password)
  await keepKey(id, key)
  await write(id, { encrypted: true, problem: undefined, dirtyAt: Date.now(), triedAt: undefined })
}
export async function stopEncrypting() {
  const id = await me()
  await db.kv.delete(KEY)
  await write(id, { encrypted: false, problem: undefined, dirtyAt: Date.now(), triedAt: undefined })
}

const openWith = async (c: CopyInfo, payload: string, password?: string): Promise<{ text: string; key?: VaultKey }> => {
  if (!c.crypto) return { text: await unpack(payload, null) }
  const mine = await myKey(await me())
  if (password === undefined && mine?.salt === c.crypto.salt) return { text: await unpack(payload, c.crypto, mine), key: mine }
  if (password === undefined) throw new WrongPassword()
  const key = await makeKey(password, c.crypto)
  return { text: await unpack(payload, c.crypto, key), key }
}
const load = async (c: CopyInfo) => {
  const payload = await loadCopy(c.id).catch((e) => { throw explain(e) })
  if (!payload) throw new CloudError('refused', 'Эта копия удалена. Откройте список ещё раз')
  return payload
}

/** This phone starts using the password chosen on another one */
export const unlockWith = (password: string) =>
  inLine(async () => {
    const id = await me()
    const c = (await listCopies(id)).find((x) => x.crypto)
    if (!c) return write(id, { problem: undefined })
    const { key } = await openWith(c, await load(c), password)
    await keepKey(id, key!)
    await write(id, { encrypted: true, problem: undefined, dirtyAt: Date.now(), triedAt: undefined })
  })

/** Whether the phone can open this copy without asking for the password */
export const canOpen = async (c: CopyInfo) => !c.crypto || (await myKey(await me()))?.salt === c.crypto.salt

/** Replaces everything on the phone with the copy. Nothing is touched when the copy does not open. */
export const restoreCopy = (c: CopyInfo, password?: string) =>
  inLine(async () => {
    const id = await me()
    const { text, key } = await openWith(c, await load(c), password)
    await importJSON(text)
    const s = await read(id)
    // a new phone goes on the same way as the old one
    if (key && s?.encrypted !== false) await keepKey(id, key)
    await write(id, { hash: undefined, problem: undefined, ...(s ? {} : { on: true }), ...(key && s?.encrypted !== false ? { encrypted: true } : {}), lastAt: Date.now(), triedAt: Date.now(), dirtyAt: undefined })
  })

export const deleteAllCopies = () =>
  inLine(async () => {
    const id = await me()
    await deleteCopies(id).catch((e) => { throw explain(e) })
    await db.kv.delete(KEY)
    await write(id, { on: false, encrypted: undefined, hash: undefined, lastAt: undefined, uploadedAt: undefined, dirtyAt: undefined, problem: undefined, workouts: undefined })
  })
