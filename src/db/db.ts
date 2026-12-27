import Dexie, { type Table } from 'dexie'
import type { BodyEntry, Exercise, OutboxPost, Program, Session } from './types'

export interface KV {
  key: string
  value: unknown
}

export class GymDB extends Dexie {
  exercises!: Table<Exercise, number>
  programs!: Table<Program, number>
  sessions!: Table<Session, number>
  body!: Table<BodyEntry, number>
  kv!: Table<KV, string>
  outbox!: Table<OutboxPost, string>

  constructor(name = 'gym-tracker') {
    super(name)
    this.version(1).stores({
      exercises: '++id, name, muscle',
      programs: '++id, order',
      sessions: '++id, status, startedAt, programId',
      body: '++id, date',
      kv: 'key',
    })
    this.version(2).stores({
      exercises: '++id, name, muscle, sharedId',
    })
    // posts waiting for a network; the other tables stay as they are
    this.version(3).stores({ outbox: 'id, createdAt' })
  }
}

export const db = new GymDB()
