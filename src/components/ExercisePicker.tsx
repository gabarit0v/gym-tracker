import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { MUSCLE_LABELS, type Exercise } from '../db/types'
import { Sheet, inputCls } from './ui'

export function ExercisePicker({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (e: Exercise) => void }) {
  const [q, setQ] = useState('')
  const all = useLiveQuery(() => db.exercises.toArray(), [], [])
  const list = useMemo(
    () => all.filter((e) => e.name.toLowerCase().includes(q.toLowerCase())).sort((a, b) => a.name.localeCompare(b.name, 'ru')),
    [all, q],
  )
  return (
    <Sheet open={open} onClose={onClose} title="Выбери упражнение">
      <input className={inputCls} placeholder="Поиск…" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="divide-y divide-line">
        {list.map((e) => (
          <button
            key={e.id}
            className="flex min-h-14 w-full items-center justify-between gap-2 text-left active:bg-card2"
            onClick={() => {
              onPick(e)
              setQ('')
              onClose()
            }}
          >
            <span>{e.name}</span>
            <span className="text-sm text-muted">{MUSCLE_LABELS[e.muscle]}</span>
          </button>
        ))}
        {!list.length && <p className="py-4 text-muted">Ничего не нашлось. Добавь упражнение в разделе «Упражнения».</p>}
      </div>
    </Sheet>
  )
}
