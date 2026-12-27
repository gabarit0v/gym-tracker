import type { Photo } from '../lib/photo'
import type { PostSummary } from '../lib/postSummary'
import { DEFAULT_APPEARANCE, type Appearance } from '../theme/themes'

export type MuscleGroup =
  | 'chest' | 'back' | 'shoulders' | 'biceps' | 'triceps' | 'forearms'
  | 'quads' | 'hamstrings' | 'glutes' | 'calves' | 'abs' | 'other'

export type Equipment = 'barbell' | 'dumbbell' | 'machine' | 'cable' | 'bodyweight'

export type SetType = 'normal' | 'warmup' | 'drop'

export interface Exercise {
  id?: number
  name: string
  muscle: MuscleGroup
  equipment: Equipment
  notes: string
  restSec: number
  sets: number
  repMin: number
  repMax: number
  weightStep: number
  isDemo?: boolean
  /** id of the row in the shared (cloud) exercise library, if linked */
  sharedId?: string
  /** created by an admin/owner while the app could not publish it yet */
  pendingShare?: boolean
}

export interface ProgramExercise {
  uid: string
  exerciseId: number
  sets?: number
  repMin?: number
  repMax?: number
  restSec?: number
  /** Exercises sharing the same letter are performed as a superset */
  superset?: string
  /** Each working set is followed by a drop set */
  dropset?: boolean
}

export interface ProgramDay {
  id: string
  name: string
  exercises: ProgramExercise[]
}

export interface Program {
  id?: number
  name: string
  order: number
  days: ProgramDay[]
  inRotation: boolean
  isDemo?: boolean
}

export interface SetEntry {
  weight: number
  reps: number
  rpe?: number | null
  type: SetType
  done: boolean
}

export interface SessionExercise {
  uid: string
  exerciseId: number
  repMin: number
  repMax: number
  restSec: number
  superset?: string
  dropset?: boolean
  /** Text hint from progression logic, shown during the workout */
  hint?: string
  /** Advice about this exercise written by the AI, shown instead of the hint */
  tip?: string
  /** Working sets from the previous session, for the "last time" column */
  prev?: { weight: number; reps: number }[]
  sets: SetEntry[]
}

/** Who sees a workout: everybody who may open my profile, accepted followers, only me */
export type Visibility = 'all' | 'followers' | 'me'

export interface Session {
  id?: number
  status: 'active' | 'done'
  startedAt: number
  finishedAt?: number
  programId?: number
  dayId?: string
  programName?: string
  dayName?: string
  exercises: SessionExercise[]
  notes: string
  timerOff?: boolean
  isDemo?: boolean
  /** id and time of the post in the feed, if this workout was published */
  postId?: string
  postedAt?: number
  /** chosen when the workout was saved; undefined = before there was a choice, the same as 'all' */
  visibility?: Visibility
}

/** A post that waits to be sent, with everything it needs inside */
export interface OutboxPost {
  id: string // the post will have the same id on the server
  userId: string
  sessionId: number
  createdAt: number
  startedAt: number
  durationMin: number
  title: string
  notes: string
  summary: PostSummary
  photos: Photo[]
  visibility?: Exclude<Visibility, 'me'>
  /** the server refused the post; it stays here until the person decides */
  error?: string
}

export interface BodyEntry {
  id?: number
  date: string // YYYY-MM-DD
  weight?: number
  waist?: number
  chest?: number
  arm?: number
  thigh?: number
  hips?: number
  neck?: number
  isDemo?: boolean
}

export const BODY_FIELDS = ['weight', 'waist', 'chest', 'arm', 'thigh', 'hips', 'neck'] as const
export type BodyField = (typeof BODY_FIELDS)[number]

export const BODY_LABELS: Record<BodyField, string> = {
  weight: 'Вес, кг',
  waist: 'Талия, см',
  chest: 'Грудь, см',
  arm: 'Бицепс, см',
  thigh: 'Бедро, см',
  hips: 'Ягодицы, см',
  neck: 'Шея, см',
}

export const MUSCLE_LABELS: Record<MuscleGroup, string> = {
  chest: 'Грудь',
  back: 'Спина',
  shoulders: 'Плечи',
  biceps: 'Бицепс',
  triceps: 'Трицепс',
  forearms: 'Предплечья',
  quads: 'Квадрицепс',
  hamstrings: 'Бицепс бедра',
  glutes: 'Ягодицы',
  calves: 'Икры',
  abs: 'Пресс',
  other: 'Другое',
}

export const EQUIPMENT_LABELS: Record<Equipment, string> = {
  barbell: 'Штанга',
  dumbbell: 'Гантели',
  machine: 'Тренажёр',
  cable: 'Блок',
  bodyweight: 'Свой вес',
}

export interface AiSettings {
  provider: 'gemini' | 'openrouter' | 'cloud'
  apiKey: string
  model: string
}

export interface Settings {
  restTimerEnabled: boolean
  timerSound: boolean
  barWeight: number
  plates: number[]
  prefill: 'suggested' | 'last'
  lastBackupAt?: number
  ai: AiSettings
  appearance: Appearance
  /** opened monthly and yearly reports, ids like "2026-11" and "2026" */
  recapSeen: string[]
  /** what is chosen at first when a workout is being saved */
  visibility: Visibility
  /** show the whole history in the profile; undefined = not asked yet */
  shareTraining?: boolean
  /** let the AI write advice during a workout; undefined = yes, once an AI is set up */
  aiTips?: boolean
}

export const DEFAULT_SETTINGS: Settings = {
  restTimerEnabled: true,
  timerSound: true,
  barWeight: 20,
  plates: [25, 20, 15, 10, 5, 2.5, 1.25],
  prefill: 'suggested',
  ai: { provider: 'gemini', apiKey: '', model: 'gemini-3.5-flash-lite' },
  appearance: DEFAULT_APPEARANCE,
  recapSeen: [],
  visibility: 'all',
}
