import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { EQUIPMENT_LABELS, MUSCLE_LABELS, type Equipment, type Exercise, type MuscleGroup } from '../db/types'
import { Button, Card, Field, Header, NumField, Page, Sheet, inputCls } from '../components/ui'
import { go } from '../router'

const EMPTY: Exercise = { name: '', muscle: 'chest', equipment: 'machine', notes: '', restSec: 90, sets: 3, repMin: 8, repMax: 12, weightStep: 2.5 }

export function ExercisesScreen() {
  const all = useLiveQuery(() => db.exercises.toArray(), [], [])
  const [q, setQ] = useState('')
  const [edit, setEdit] = useState<Exercise | null>(null)
  const groups = useMemo(() => {
    const m = new Map<MuscleGroup, Exercise[]>()
    for (const e of all.filter((x) => x.name.toLowerCase().includes(q.toLowerCase())).sort((a, b) => a.name.localeCompare(b.name, 'ru'))) {
      m.set(e.muscle, [...(m.get(e.muscle) ?? []), e])
    }
    return m
  }, [all, q])

  return (
    <>
      <Header title="Упражнения" backBtn right={<Button variant="primary" onClick={() => setEdit({ ...EMPTY })}>+</Button>} />
      <Page>
        <input className={inputCls} placeholder="Поиск…" value={q} onChange={(e) => setQ(e.target.value)} />
        <Button variant="primary" className="w-full" onClick={() => setEdit({ ...EMPTY })}>+ Своё упражнение</Button>
        {(Object.keys(MUSCLE_LABELS) as MuscleGroup[]).filter((m) => groups.has(m)).map((m) => (
          <div key={m}>
            <h2 className="px-1 pb-1 pt-3 text-sm font-semibold uppercase text-muted">{MUSCLE_LABELS[m]}</h2>
            <Card className="divide-y divide-line p-0">
              {groups.get(m)!.map((e) => (
                <button key={e.id} className="flex min-h-14 w-full items-center justify-between px-4 text-left active:bg-card2" onClick={() => setEdit(e)}>
                  <span>{e.name}</span>
                  <span className="text-sm text-muted">{e.sets}×{e.repMin}–{e.repMax}</span>
                </button>
              ))}
            </Card>
          </div>
        ))}
      </Page>
      {edit && <ExerciseForm ex={edit} onClose={() => setEdit(null)} />}
    </>
  )
}

export function ExerciseForm({ ex, onClose, onSaved }: { ex: Exercise; onClose: () => void; onSaved?: (e: Exercise) => void }) {
  const [v, setV] = useState(ex)
  const used = useLiveQuery(
    async () => (ex.id ? (await db.sessions.filter((s) => s.exercises.some((e) => e.exerciseId === ex.id)).count()) + (await db.programs.filter((p) => p.days.some((d) => d.exercises.some((e) => e.exerciseId === ex.id))).count()) : 0),
    [ex.id],
    0,
  )
  const save = async () => {
    if (!v.name.trim()) return alert('Введи название')
    if (v.repMin > v.repMax) return alert('Минимум повторов больше максимума')
    const name = v.name.trim()
    const dup = await db.exercises.where('name').equalsIgnoreCase(name).first()
    if (dup && dup.id !== v.id) return alert('Упражнение с таким названием уже есть')
    const id = await db.exercises.put({ ...v, name })
    onSaved?.({ ...v, name, id })
    onClose()
  }
  return (
    <Sheet open onClose={onClose} title={ex.id ? 'Упражнение' : 'Новое упражнение'}>
      <Field label="Название"><input className={inputCls} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Группа мышц">
          <select className={inputCls} value={v.muscle} onChange={(e) => setV({ ...v, muscle: e.target.value as MuscleGroup })}>
            {Object.entries(MUSCLE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Field>
        <Field label="Снаряд">
          <select className={inputCls} value={v.equipment} onChange={(e) => setV({ ...v, equipment: e.target.value as Equipment })}>
            {Object.entries(EQUIPMENT_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Field>
        <Field label="Подходов"><NumField step="int" value={v.sets} onChange={(n) => setV({ ...v, sets: n ?? 1 })} /></Field>
        <Field label="Отдых, сек"><NumField step="int" value={v.restSec} onChange={(n) => setV({ ...v, restSec: n ?? 0 })} /></Field>
        <Field label="Повторы от"><NumField step="int" value={v.repMin} onChange={(n) => setV({ ...v, repMin: n ?? 1 })} /></Field>
        <Field label="Повторы до"><NumField step="int" value={v.repMax} onChange={(n) => setV({ ...v, repMax: n ?? 1 })} /></Field>
        <Field label="Шаг веса, кг"><NumField value={v.weightStep} onChange={(n) => setV({ ...v, weightStep: n ?? 0 })} /></Field>
      </div>
      <Field label="Заметка (видна во время тренировки)">
        <textarea className="min-h-20 w-full rounded-lg bg-card2 p-3 outline-none focus:ring-2 focus:ring-accent" value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} placeholder="например: хват уже, сиденье на 4" />
      </Field>
      <Button variant="primary" className="w-full" onClick={save}>Сохранить</Button>
      {ex.id && <Button className="w-full" onClick={() => go(`/stats/exercise/${ex.id}`)}>Статистика</Button>}
      {ex.id && (
        <Button
          variant="danger"
          className="w-full"
          disabled={used > 0}
          onClick={async () => {
            if (!confirm('Удалить упражнение?')) return
            await db.exercises.delete(ex.id!)
            onClose()
          }}
        >
          {used > 0 ? 'Используется в истории или программах' : 'Удалить'}
        </Button>
      )}
    </Sheet>
  )
}
