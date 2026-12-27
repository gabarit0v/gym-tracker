import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { EQUIPMENT_LABELS, MUSCLE_LABELS, type Equipment, type Exercise, type MuscleGroup } from '../db/types'
import { Button, Card, Empty, Field, Header, IconButton, NumField, Page, Sheet, Skeleton, areaCls, inputCls } from '../components/ui'
import { alertDialog, confirmDialog } from '../components/dialog'
import { DumbbellIcon, PlusIcon } from '../components/icons'
import { go } from '../router'
import { cloudEnabled } from '../cloud/config'
import { getCloud, syncQuietly, useCloud } from '../cloud/cloud'
import { supabaseRemote } from '../cloud/remote'
import { canShareExercises, pushSharedFields } from '../cloud/sync'

const EMPTY: Exercise = { name: '', muscle: 'chest', equipment: 'machine', notes: '', restSec: 90, sets: 3, repMin: 8, repMax: 12, weightStep: 2.5 }

export function ExercisesScreen() {
  const all = useLiveQuery(() => db.exercises.toArray(), [])
  const [q, setQ] = useState('')
  const [edit, setEdit] = useState<Exercise | null>(null)
  const groups = useMemo(() => {
    const m = new Map<MuscleGroup, Exercise[]>()
    for (const e of (all ?? []).filter((x) => x.name.toLowerCase().includes(q.toLowerCase())).sort((a, b) => a.name.localeCompare(b.name, 'ru'))) {
      m.set(e.muscle, [...(m.get(e.muscle) ?? []), e])
    }
    return m
  }, [all, q])

  return (
    <>
      <Header title="Упражнения" backBtn right={<IconButton label="Новое упражнение" className="bg-accent text-on-accent" onClick={() => setEdit({ ...EMPTY })}><PlusIcon /></IconButton>} />
      <Page>
        <input className={`${inputCls} bg-card! shadow-soft`} placeholder="Поиск…" value={q} onChange={(e) => setQ(e.target.value)} />
        <Button variant="primary" className="w-full" onClick={() => setEdit({ ...EMPTY })}>+ Своё упражнение</Button>
        {!all && <Skeleton heights={[200, 260]} />}
        {all && !groups.size && <Empty icon={<DumbbellIcon size={30} />} title="Ничего не найдено">Создайте упражнение кнопкой выше.</Empty>}
        {(Object.keys(MUSCLE_LABELS) as MuscleGroup[]).filter((m) => groups.has(m)).map((m) => (
          <div key={m}>
            <h2 className="px-1 pt-3 pb-2 text-lg font-bold tracking-tight">{MUSCLE_LABELS[m]}</h2>
            <Card className="divide-y divide-line overflow-hidden p-0">
              {groups.get(m)!.map((e) => (
                <button key={e.id} className="tap-soft flex min-h-14 w-full items-center justify-between gap-3 px-4 text-left" onClick={() => setEdit(e)}>
                  <span>{e.name}</span>
                  <span className="shrink-0 text-sm text-muted tabular-nums">{e.sets}×{e.repMin}–{e.repMax}</span>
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
  const cloud = useCloud()
  const locked = cloudEnabled && !!ex.sharedId && cloud.role !== 'owner' // name/muscle/equipment of a shared exercise: owner only
  const used = useLiveQuery(
    async () => (ex.id ? (await db.sessions.filter((s) => s.exercises.some((e) => e.exerciseId === ex.id)).count()) + (await db.programs.filter((p) => p.days.some((d) => d.exercises.some((e) => e.exerciseId === ex.id))).count()) : 0),
    [ex.id],
    0,
  )
  const save = async () => {
    if (!v.name.trim()) return alertDialog('Введите название')
    if (v.repMin > v.repMax) return alertDialog('Минимум повторов больше максимума')
    const name = v.name.trim()
    const dup = await db.exercises.where('name').equalsIgnoreCase(name).first()
    if (dup && dup.id !== v.id) return alertDialog('Упражнение с таким названием уже есть')
    const role = getCloud().role
    // new exercise by an owner/admin goes to the shared library (published right away when online)
    const toSave = { ...v, name, ...(!v.id && cloudEnabled && canShareExercises(role) ? { pendingShare: true } : {}) }
    const id = await db.exercises.put(toSave)
    onSaved?.({ ...toSave, id })
    if (cloudEnabled && role) {
      if (!v.id) syncQuietly()
      else if (role === 'owner' && v.sharedId) pushSharedFields(supabaseRemote, { ...toSave, id }).catch(() => undefined)
    }
    onClose()
  }
  return (
    <Sheet open onClose={onClose} title={ex.id ? 'Упражнение' : 'Новое упражнение'}>
      <Field label="Название"><input className={inputCls} disabled={locked} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
      {locked && <p className="text-sm text-muted">Упражнение из общей библиотеки: название, группу мышц и оборудование изменяет владелец. Подходы, повторы, отдых и заметку вы настраиваете самостоятельно.</p>}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Группа мышц">
          <select className={inputCls} disabled={locked} value={v.muscle} onChange={(e) => setV({ ...v, muscle: e.target.value as MuscleGroup })}>
            {Object.entries(MUSCLE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Field>
        <Field label="Оборудование">
          <select className={inputCls} disabled={locked} value={v.equipment} onChange={(e) => setV({ ...v, equipment: e.target.value as Equipment })}>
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
        <textarea className={areaCls} value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} placeholder="например: хват уже, сиденье на 4" />
      </Field>
      <Button variant="primary" className="w-full" onClick={save}>Сохранить</Button>
      {ex.id && <Button className="w-full" onClick={() => go(`/stats/exercise/${ex.id}`)}>Статистика</Button>}
      {ex.id && (
        <Button
          variant="danger"
          className="w-full"
          disabled={used > 0 || locked}
          onClick={async () => {
            const shared = cloudEnabled && !!ex.sharedId
            if (!(await confirmDialog(shared ? 'Удалить упражнение из общей библиотеки для всех участников?' : 'Удалить упражнение?', { ok: 'Удалить', danger: true }))) return
            if (shared) {
              try {
                await supabaseRemote.remove(ex.sharedId!)
              } catch (e) {
                return alertDialog('Не удалось удалить в облаке', (e as Error).message)
              }
            }
            await db.exercises.delete(ex.id!)
            onClose()
          }}
        >
          {locked ? 'Общее упражнение удаляет владелец' : used > 0 ? 'Используется в истории или программах' : 'Удалить'}
        </Button>
      )}
    </Sheet>
  )
}
