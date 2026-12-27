import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { MUSCLE_LABELS, type Exercise, type MuscleGroup } from '../db/types'
import { Button, Sheet, inputCls } from './ui'
import { ExerciseForm } from '../screens/Exercises'

export function ExercisePicker({ open, onClose, onPick, title = 'Выберите упражнение', muscle }: { open: boolean; onClose: () => void; onPick: (e: Exercise) => void; title?: string; /** this muscle group goes first */ muscle?: MuscleGroup }) {
  const [q, setQ] = useState('')
  const [creating, setCreating] = useState(false)
  const all = useLiveQuery(() => db.exercises.toArray(), [], [])
  const list = useMemo(
    () => all.filter((e) => e.name.toLowerCase().includes(q.toLowerCase())).sort((a, b) => Number(b.muscle === muscle) - Number(a.muscle === muscle) || a.name.localeCompare(b.name, 'ru')),
    [all, q, muscle],
  )
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <input className={inputCls} placeholder="Поиск…" value={q} onChange={(e) => setQ(e.target.value)} />
      <Button variant="primary" className="w-full" onClick={() => setCreating(true)}>+ Новое упражнение{q.trim() ? ` «${q.trim()}»` : ''}</Button>
      <div className="divide-y divide-line">
        {list.map((e) => (
          <button
            key={e.id}
            className="tap-soft flex min-h-14 w-full items-center justify-between gap-3 text-left"
            onClick={() => {
              onPick(e)
              setQ('')
              onClose()
            }}
          >
            <span>{e.name}</span>
            <span className="shrink-0 text-sm text-muted">{MUSCLE_LABELS[e.muscle]}</span>
          </button>
        ))}
        {!list.length && <p className="py-4 text-muted">Ничего не найдено. Создайте упражнение кнопкой выше.</p>}
      </div>
      {creating && (
        <ExerciseForm
          ex={{ name: q.trim(), muscle: muscle ?? 'chest', equipment: 'machine', notes: '', restSec: 90, sets: 3, repMin: 8, repMax: 12, weightStep: 2.5 }}
          onClose={() => setCreating(false)}
          onSaved={(e) => {
            onPick(e)
            setQ('')
            onClose()
          }}
        />
      )}
    </Sheet>
  )
}
