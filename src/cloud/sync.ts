import { db } from '../db/db'
import type { Equipment, Exercise, MuscleGroup } from '../db/types'
import { EQUIPMENT_LABELS, MUSCLE_LABELS } from '../db/types'

export type Role = 'owner' | 'admin' | 'member'

/** A member only reads the shared library */
export const canShareExercises = (role: Role | null) => role === 'owner' || role === 'admin'

export interface RemoteExercise {
  id: string
  name: string
  muscle: string
  equipment: string
  notes: string
  sets: number
  rep_min: number
  rep_max: number
  rest_sec: number
  weight_step: number
}

/** The part of the server the sync needs. Real one: cloud/remote.ts, tests use an in-memory fake. */
export interface Remote {
  list(): Promise<RemoteExercise[]>
  insert(e: Omit<RemoteExercise, 'id'>): Promise<RemoteExercise>
  update(id: string, patch: Partial<Omit<RemoteExercise, 'id'>>): Promise<void>
  remove(id: string): Promise<void>
}

/** Names are compared without case, spaces and the ё/е difference. */
export const nameKey = (s: string) => s.toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim()

export const toRemote = (e: Exercise): Omit<RemoteExercise, 'id'> => ({
  name: e.name,
  muscle: e.muscle,
  equipment: e.equipment,
  notes: e.notes,
  sets: e.sets,
  rep_min: e.repMin,
  rep_max: e.repMax,
  rest_sec: e.restSec,
  weight_step: e.weightStep,
})

const fromRemote = (r: RemoteExercise): Omit<Exercise, 'id'> => ({
  name: r.name,
  muscle: (r.muscle in MUSCLE_LABELS ? r.muscle : 'other') as MuscleGroup,
  equipment: (r.equipment in EQUIPMENT_LABELS ? r.equipment : 'machine') as Equipment,
  notes: r.notes ?? '',
  sets: r.sets,
  repMin: r.rep_min,
  repMax: r.rep_max,
  restSec: r.rest_sec,
  weightStep: r.weight_step,
  sharedId: r.id,
})

export interface SyncResult {
  added: number // new exercises received
  linked: number // existing local exercises matched to shared ones
  pushed: number // local exercises published
}

/**
 * Pull first, then push what is pending (only for roles that may publish).
 * Shared fields: name, muscle, equipment. Personal (never overwritten): sets, reps, rest, step, notes.
 */
export async function syncExercises(remote: Remote, role: Role | null): Promise<SyncResult> {
  const res: SyncResult = { added: 0, linked: 0, pushed: 0 }
  const remoteList = await remote.list()
  const local = await db.exercises.toArray()
  const bySharedId = new Map(local.filter((e) => e.sharedId).map((e) => [e.sharedId!, e]))
  const unlinkedByName = new Map(local.filter((e) => !e.sharedId).map((e) => [nameKey(e.name), e]))
  const takenNames = new Set(local.map((e) => nameKey(e.name)))

  // deleted by the owner on the server: keep the local copy (history refers to it) but unlink it
  const remoteIds = new Set(remoteList.map((r) => r.id))
  for (const e of local) {
    if (e.sharedId && !remoteIds.has(e.sharedId)) {
      await db.exercises.update(e.id!, { sharedId: undefined })
      bySharedId.delete(e.sharedId)
    }
  }

  for (const r of remoteList) {
    const linked = bySharedId.get(r.id)
    if (linked) {
      const patch: Partial<Exercise> = {}
      const next = fromRemote(r)
      if (linked.name !== next.name && !takenNames.has(nameKey(next.name))) patch.name = next.name
      if (linked.muscle !== next.muscle) patch.muscle = next.muscle
      if (linked.equipment !== next.equipment) patch.equipment = next.equipment
      if (Object.keys(patch).length) await db.exercises.update(linked.id!, patch)
      continue
    }
    const sameName = unlinkedByName.get(nameKey(r.name))
    if (sameName) {
      await db.exercises.update(sameName.id!, { sharedId: r.id, pendingShare: false })
      unlinkedByName.delete(nameKey(r.name))
      res.linked++
    } else {
      await db.exercises.add(fromRemote(r))
      takenNames.add(nameKey(r.name))
      res.added++
    }
  }

  if (canShareExercises(role)) {
    const pending = (await db.exercises.toArray()).filter((e) => e.pendingShare && !e.sharedId)
    for (const e of pending) {
      const row = await remote.insert(toRemote(e))
      await db.exercises.update(e.id!, { sharedId: row.id, pendingShare: false })
      res.pushed++
    }
  }
  return res
}

/** Marks every local exercise that is not shared yet for publishing (one-time "publish my library"). */
export async function markAllForPublishing(): Promise<number> {
  const unshared = (await db.exercises.toArray()).filter((e) => !e.sharedId && !e.pendingShare)
  await db.exercises.bulkUpdate(unshared.map((e) => ({ key: e.id!, changes: { pendingShare: true } })))
  return unshared.length
}

/** The owner changed a linked exercise: push the shared fields. */
export async function pushSharedFields(remote: Remote, e: Exercise) {
  if (!e.sharedId) return
  await remote.update(e.sharedId, { name: e.name, muscle: e.muscle, equipment: e.equipment })
}
