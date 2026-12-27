import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import type { Exercise, Program, ProgramDay, ProgramExercise } from '../db/types'
import { Button, Card, Field, Header, IconButton, NumField, Page, Sheet, Skeleton, Toggle, inputCls } from '../components/ui'
import { confirmDialog } from '../components/dialog'
import { DownIcon, LinkIcon, OrderIcon, PlayIcon, ReplaceIcon, TrashIcon, UnlinkIcon, UpIcon } from '../components/icons'
import { ActionList, SupersetSheet } from '../components/ExerciseActions'
import { ReorderSheet } from '../components/ReorderSheet'
import { SetBar, SetPill } from '../components/superset'
import { gather, join, leave, placeInSet, removeOne } from '../lib/supersets'
import { ExercisePicker } from '../components/ExercisePicker'
import { uid } from '../lib/id'
import { startWorkout } from '../db/workout'
import { back, go } from '../router'

export function ProgramEdit({ id }: { id: number }) {
  const [p, setP] = useState<Program | null>(null)
  const loaded = useRef(false)
  const exercises = useLiveQuery(async () => new Map((await db.exercises.toArray()).map((e) => [e.id!, e])), [])
  const [pickFor, setPickFor] = useState<string | null>(null)
  const [act, setAct] = useState<{ kind: 'edit' | 'superset' | 'replace' | 'order'; dayId: string; uid: string } | null>(null)

  useEffect(() => {
    db.programs.get(id).then((x) => {
      // letters of older programs could be scattered: a superset is always one block now
      setP(x ? { ...x, days: x.days.map((d) => ({ ...d, exercises: gather(d.exercises) })) } : null)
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

  const setDay = (dayId: string, f: (d: ProgramDay) => ProgramDay) => setP((cur) => cur && { ...cur, days: cur.days.map((d) => (d.id === dayId ? f(d) : d)) })
  const setList = (dayId: string, f: (l: ProgramExercise[]) => ProgramExercise[]) => setDay(dayId, (d) => ({ ...d, exercises: f(d.exercises) }))
  const nameOf = (e: ProgramExercise) => exercises.get(e.exerciseId)?.name ?? 'Упражнение удалено'
  const day = act && p.days.find((d) => d.id === act.dayId)
  const target = act && day?.exercises.find((e) => e.uid === act.uid)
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
              const place = placeInSet(d.exercises, i)
              return (
                <button
                  key={pe.uid}
                  data-flip={pe.uid}
                  className={`tap-soft relative flex min-h-15 w-full items-center gap-2 bg-card2 py-1.5 pr-3 text-left ${place ? 'pl-5' : 'pl-3'} rounded-2xl ${place && !place.first ? 'rounded-t-md' : ''} ${place && !place.last ? 'mb-1! rounded-b-md' : ''}`}
                  onClick={() => setAct({ kind: 'edit', dayId: d.id, uid: pe.uid })}
                >
                  <SetBar place={place} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">
                      {ex?.name ?? '?'}
                      {pe.dropset && <span className="ml-1.5 text-xs font-semibold text-drop">+дроп</span>}
                    </span>
                    <span className="block text-sm text-muted">
                      {pe.sets ?? ex?.sets}×{pe.repMin ?? ex?.repMin}–{pe.repMax ?? ex?.repMax} · отдых {pe.restSec ?? ex?.restSec} с
                    </span>
                  </span>
                  <SetPill place={place} />
                </button>
              )
            })}
            {d.exercises.length > 1 && (
              <Button variant="ghost" className="flex w-full items-center justify-center gap-2 text-sm" onClick={() => setAct({ kind: 'order', dayId: d.id, uid: '' })}>
                <OrderIcon size={18} /> Изменить порядок упражнений
              </Button>
            )}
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
      {act?.kind === 'edit' && target && (
        <OverrideSheet
          key={target.uid}
          ex={exercises.get(target.exerciseId)}
          pe={target}
          onClose={() => setAct(null)}
          onSave={(pe) => setList(act.dayId, (l) => l.map((x) => (x.uid === pe.uid ? { ...pe, superset: x.superset } : x)))}
          onOpen={(kind) => setAct({ ...act, kind })}
          onLeave={target.superset ? () => setList(act.dayId, (l) => leave(l, target.uid)) : undefined}
          canJoin={!target.superset && day!.exercises.length > 1}
          onRemove={() => setList(act.dayId, (l) => removeOne(l, target.uid))}
        />
      )}
      {act?.kind === 'superset' && target && (
        <SupersetSheet list={day!.exercises} uid={target.uid} label={nameOf} onClose={() => setAct(null)} onPick={(to) => { setAct(null); setList(act.dayId, (l) => join(l, target.uid, to)) }} />
      )}
      {act?.kind === 'order' && day && (
        <ReorderSheet
          list={day.exercises}
          label={nameOf}
          onChange={(l) => setList(act.dayId, () => l)}
          onRemove={(uid) => setList(act.dayId, (l) => removeOne(l, uid))}
          onClose={() => setAct(null)}
        />
      )}
      <ExercisePicker
        open={act?.kind === 'replace'}
        title="Заменить упражнение"
        muscle={target ? exercises.get(target.exerciseId)?.muscle : undefined}
        onClose={() => setAct(null)}
        onPick={(e) => target && setList(act!.dayId, (l) => l.map((x) => (x.uid === target.uid ? { ...x, exerciseId: e.id! } : x)))}
      />
    </>
  )
}

function OverrideSheet({ ex, pe, onClose, onSave, onOpen, onLeave, canJoin, onRemove }: {
  ex?: Exercise
  pe: ProgramExercise
  onClose: () => void
  onSave: (p: ProgramExercise) => void
  onOpen: (kind: 'superset' | 'replace' | 'order') => void
  onLeave?: () => void
  canJoin: boolean
  onRemove: () => void
}) {
  const [v, setV] = useState(pe)
  const save = () => {
    onSave(v)
    onClose()
  }
  // what is typed above must not be lost when another window opens
  const open = (kind: 'superset' | 'replace' | 'order') => {
    onSave(v)
    onOpen(kind)
  }
  return (
    <Sheet open onClose={save} title={ex?.name ?? 'Упражнение'}>
      <p className="text-sm text-muted">Если поле пустое, используется значение из карточки упражнения ({ex?.sets}×{ex?.repMin}–{ex?.repMax}, {ex?.restSec}с).</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Подходов"><NumField step="int" allowEmpty value={v.sets ?? null} placeholder={String(ex?.sets ?? '')} onChange={(n) => setV({ ...v, sets: n ?? undefined })} /></Field>
        <Field label="Отдых, сек"><NumField step="int" allowEmpty value={v.restSec ?? null} placeholder={String(ex?.restSec ?? '')} onChange={(n) => setV({ ...v, restSec: n ?? undefined })} /></Field>
        <Field label="Повторы от"><NumField step="int" allowEmpty value={v.repMin ?? null} placeholder={String(ex?.repMin ?? '')} onChange={(n) => setV({ ...v, repMin: n ?? undefined })} /></Field>
        <Field label="Повторы до"><NumField step="int" allowEmpty value={v.repMax ?? null} placeholder={String(ex?.repMax ?? '')} onChange={(n) => setV({ ...v, repMax: n ?? undefined })} /></Field>
      </div>
      <Toggle label="Дропсет после последнего подхода" checked={!!v.dropset} onChange={(d) => setV({ ...v, dropset: d })} />
      <Button variant="primary" className="w-full" onClick={save}>Готово</Button>
      <ActionList
        actions={[
          { icon: <ReplaceIcon />, label: 'Заменить упражнение', onClick: () => open('replace') },
          onLeave && { icon: <UnlinkIcon />, label: 'Убрать из суперсета', onClick: () => { save(); onLeave() } },
          canJoin && { icon: <LinkIcon />, label: 'Добавить в суперсет', onClick: () => open('superset') },
          { icon: <TrashIcon />, label: 'Удалить из дня', danger: true, onClick: () => { onRemove(); onClose() } },
        ]}
      />
    </Sheet>
  )
}
