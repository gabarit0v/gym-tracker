import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import type { Exercise, Program, ProgramDay, ProgramExercise } from '../db/types'
import { Button, Card, Chip, Field, Header, IconButton, NumField, Page, Sheet, Skeleton, Toggle, inputCls } from '../components/ui'
import { confirmDialog } from '../components/dialog'
import { DownIcon, PlayIcon, UpIcon } from '../components/icons'
import { ExercisePicker } from '../components/ExercisePicker'
import { uid } from '../lib/id'
import { startWorkout } from '../db/workout'
import { back, go } from '../router'

const LETTERS = ['', 'A', 'B', 'C', 'D']

export function ProgramEdit({ id }: { id: number }) {
  const [p, setP] = useState<Program | null>(null)
  const loaded = useRef(false)
  const exercises = useLiveQuery(async () => new Map((await db.exercises.toArray()).map((e) => [e.id!, e])), [])
  const [pickFor, setPickFor] = useState<string | null>(null)
  const [edit, setEdit] = useState<{ dayId: string; pe: ProgramExercise } | null>(null)

  useEffect(() => {
    db.programs.get(id).then((x) => {
      setP(x ?? null)
      loaded.current = true
    })
  }, [id])
  useEffect(() => {
    if (loaded.current && p) void db.programs.put(p)
  }, [p])

  if (!p || !exercises)
    return (
      <>
        <Header title={p?.name ?? ''} backBtn />
        <Page><Skeleton heights={[150, 320, 320]} /></Page>
      </>
    )

  const setDay = (dayId: string, f: (d: ProgramDay) => ProgramDay) => setP({ ...p, days: p.days.map((d) => (d.id === dayId ? f(d) : d)) })
  const moveIn = <T,>(arr: T[], i: number, dir: -1 | 1) => {
    const a = [...arr]
    const j = i + dir
    if (j < 0 || j >= a.length) return a
    ;[a[i], a[j]] = [a[j], a[i]]
    return a
  }

  return (
    <>
      <Header title={p.name} backBtn />
      <Page flip={p.days.map((d) => `${d.id}:${d.exercises.map((e) => e.uid).join('.')}`).join()}>
        <Card className="space-y-2">
          <Field label="Название">
            <input className={inputCls} value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} />
          </Field>
          <Toggle label="В ротации" checked={p.inRotation} onChange={(v) => setP({ ...p, inRotation: v })} />
        </Card>

        {p.days.map((d, di) => (
          <Card key={d.id} flip={d.id} className="space-y-2">
            <div className="flex items-center">
              <input className={`${inputCls} mr-1 text-lg font-bold`} value={d.name} onChange={(e) => setDay(d.id, (x) => ({ ...x, name: e.target.value }))} />
              <IconButton label="День выше" className="text-muted" disabled={di === 0} onClick={() => setP({ ...p, days: moveIn(p.days, di, -1) })}><UpIcon /></IconButton>
              <IconButton label="День ниже" className="text-muted" disabled={di === p.days.length - 1} onClick={() => setP({ ...p, days: moveIn(p.days, di, 1) })}><DownIcon /></IconButton>
            </div>
            {d.exercises.map((pe, i) => {
              const ex = exercises.get(pe.exerciseId)
              return (
                <div key={pe.uid} data-flip={pe.uid} className="flex items-center gap-1 rounded-2xl bg-card2 py-1 pr-1 pl-3">
                  <button className="tap-soft min-h-13 min-w-0 flex-1 text-left" onClick={() => setEdit({ dayId: d.id, pe })}>
                    <p className="font-medium">
                      {pe.superset && <span className="mr-1.5 rounded-md bg-accent px-1.5 text-xs font-bold text-on-accent">{pe.superset}</span>}
                      {ex?.name ?? '?'}
                      {pe.dropset && <span className="ml-1 text-xs font-semibold text-drop">+дроп</span>}
                    </p>
                    <p className="text-sm text-muted">
                      {pe.sets ?? ex?.sets}×{pe.repMin ?? ex?.repMin}–{pe.repMax ?? ex?.repMax} · отдых {pe.restSec ?? ex?.restSec}с
                    </p>
                  </button>
                  <div className="flex">
                    <button aria-label="Выше" className="flex h-12 w-9 items-center justify-center text-muted disabled:opacity-25" disabled={i === 0} onClick={() => setDay(d.id, (x) => ({ ...x, exercises: moveIn(x.exercises, i, -1) }))}><UpIcon size={20} /></button>
                    <button aria-label="Ниже" className="flex h-12 w-9 items-center justify-center text-muted disabled:opacity-25" disabled={i === d.exercises.length - 1} onClick={() => setDay(d.id, (x) => ({ ...x, exercises: moveIn(x.exercises, i, 1) }))}><DownIcon size={20} /></button>
                  </div>
                </div>
              )
            })}
            <div className="flex gap-2">
              <Button className="flex-1" onClick={() => setPickFor(d.id)}>+ Упражнение</Button>
              <Button
                variant="primary"
                className="flex items-center gap-1.5"
                onClick={async () => {
                  await db.programs.put(p)
                  await startWorkout(p.id, d.id)
                  go('/workout')
                }}
              >
                <PlayIcon size={18} /> Начать
              </Button>
            </div>
            <Button
              variant="ghost"
              className="w-full text-sm text-danger!"
              onClick={async () => {
                if (await confirmDialog(`Удалить день «${d.name}»?`, { ok: 'Удалить', danger: true })) setP({ ...p, days: p.days.filter((x) => x.id !== d.id) })
              }}
            >
              Удалить день
            </Button>
          </Card>
        ))}

        <Button className="w-full" onClick={() => setP({ ...p, days: [...p.days, { id: uid(), name: `День ${p.days.length + 1}`, exercises: [] }] })}>
          + Добавить день
        </Button>
        <Button
          className="w-full"
          onClick={async () => {
            const copy: Program = { ...structuredClone(p), id: undefined, name: `${p.name} (копия)`, order: p.order + 0.5, isDemo: false }
            copy.days = copy.days.map((d) => ({ ...d, id: uid(), exercises: d.exercises.map((e) => ({ ...e, uid: uid() })) }))
            const nid = await db.programs.add(copy)
            go(`/programs/${nid}`)
          }}
        >
          Дублировать программу
        </Button>
        <Button
          variant="danger"
          className="w-full"
          onClick={async () => {
            if (!(await confirmDialog('Удалить программу?', { text: 'История тренировок останется.', ok: 'Удалить', danger: true }))) return
            loaded.current = false
            await db.programs.delete(p.id!)
            back()
          }}
        >
          Удалить программу
        </Button>
      </Page>

      <ExercisePicker
        open={pickFor != null}
        onClose={() => setPickFor(null)}
        onPick={(ex) => pickFor && setDay(pickFor, (d) => ({ ...d, exercises: [...d.exercises, { uid: uid(), exerciseId: ex.id! }] }))}
      />
      {edit && (
        <OverrideSheet
          ex={exercises.get(edit.pe.exerciseId)}
          pe={edit.pe}
          onClose={() => setEdit(null)}
          onSave={(pe) => setDay(edit.dayId, (d) => ({ ...d, exercises: d.exercises.map((x) => (x.uid === pe.uid ? pe : x)) }))}
          onRemove={() => setDay(edit.dayId, (d) => ({ ...d, exercises: d.exercises.filter((x) => x.uid !== edit.pe.uid) }))}
        />
      )}
    </>
  )
}

function OverrideSheet({ ex, pe, onClose, onSave, onRemove }: { ex?: Exercise; pe: ProgramExercise; onClose: () => void; onSave: (p: ProgramExercise) => void; onRemove: () => void }) {
  const [v, setV] = useState(pe)
  const save = () => {
    onSave(v)
    onClose()
  }
  return (
    <Sheet open onClose={save} title={ex?.name ?? 'Упражнение'}>
      <p className="text-sm text-muted">Пустое поле = значение из карточки упражнения ({ex?.sets}×{ex?.repMin}–{ex?.repMax}, {ex?.restSec}с).</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Подходов"><NumField step="int" allowEmpty value={v.sets ?? null} placeholder={String(ex?.sets ?? '')} onChange={(n) => setV({ ...v, sets: n ?? undefined })} /></Field>
        <Field label="Отдых, сек"><NumField step="int" allowEmpty value={v.restSec ?? null} placeholder={String(ex?.restSec ?? '')} onChange={(n) => setV({ ...v, restSec: n ?? undefined })} /></Field>
        <Field label="Повторы от"><NumField step="int" allowEmpty value={v.repMin ?? null} placeholder={String(ex?.repMin ?? '')} onChange={(n) => setV({ ...v, repMin: n ?? undefined })} /></Field>
        <Field label="Повторы до"><NumField step="int" allowEmpty value={v.repMax ?? null} placeholder={String(ex?.repMax ?? '')} onChange={(n) => setV({ ...v, repMax: n ?? undefined })} /></Field>
      </div>
      <Field label="Суперсет (одна буква у упражнений подряд = суперсет)">
        <div className="flex gap-2">
          {LETTERS.map((l) => (
            <Chip key={l} on={(v.superset ?? '') === l} onClick={() => setV({ ...v, superset: l || undefined })} className="flex-1 px-0!">
              {l || 'нет'}
            </Chip>
          ))}
        </div>
      </Field>
      <Toggle label="Дропсет после последнего подхода" checked={!!v.dropset} onChange={(d) => setV({ ...v, dropset: d })} />
      <Button variant="primary" className="w-full" onClick={save}>Готово</Button>
      <Button
        variant="danger"
        className="w-full"
        onClick={() => {
          onRemove()
          onClose()
        }}
      >
        Убрать из дня
      </Button>
    </Sheet>
  )
}
