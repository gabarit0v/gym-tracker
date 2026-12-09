import Dexie, { type Table } from 'dexie'
import type { BodyEntry, Exercise, Program, Session } from './types'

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

  constructor(name = 'gym-tracker') {
    super(name)
    this.version(1).stores({
      exercises: '++id, name, muscle',
      programs: '++id, order',
      sessions: '++id, status, startedAt, programId',
      body: '++id, date',
      kv: 'key',
    })
  }
}

export const db = new GymDB()
