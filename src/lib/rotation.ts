import type { Program, Session } from '../db/types'

export interface RotationSlot {
  programId: number
  dayId: string
  programName: string
  dayName: string
}

/** Every day of every program in rotation, in order: program.order, then day order. */
export function rotationSlots(programs: Program[]): RotationSlot[] {
  return [...programs]
    .filter((p) => p.inRotation && p.days.length)
    .sort((a, b) => a.order - b.order)
    .flatMap((p) => p.days.map((d) => ({ programId: p.id!, dayId: d.id, programName: p.name, dayName: d.name })))
}

/** The slot after the last finished workout that belongs to the rotation. */
export function nextInRotation(programs: Program[], sessions: Session[]): RotationSlot | null {
  const slots = rotationSlots(programs)
  if (!slots.length) return null
  const done = sessions.filter((s) => s.status === 'done' && s.programId != null).sort((a, b) => b.startedAt - a.startedAt)
  for (const s of done) {
    const i = slots.findIndex((x) => x.programId === s.programId && x.dayId === s.dayId)
    if (i >= 0) return slots[(i + 1) % slots.length]
  }
  return slots[0]
}
