import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import type { Program } from '../db/types'
import { startWorkout } from '../db/workout'
import { Button, Card, Empty, Header, IconButton, Page, SectionTitle, Skeleton } from '../components/ui'
import { promptDialog } from '../components/dialog'
import { DownIcon, DumbbellIcon, PlayIcon, PlusIcon, UpIcon } from '../components/icons'
import { plural } from '../lib/plural'
import { uid } from '../lib/id'
import { go } from '../router'

export function ProgramsScreen() {
  const saved = useLiveQuery(() => db.programs.orderBy('order').toArray(), [])
  const programs = saved ?? []
  const active = useLiveQuery(() => db.sessions.where('status').equals('active').count(), [], 0) > 0

  const start = async (programId?: number, dayId?: string) => {
    await startWorkout(programId, dayId)
    go('/workout')
  }

  const create = async () => {
    const name = await promptDialog('Название программы', `Программа ${programs.length + 1}`)
    if (!name) return
    const order = Math.max(-1, ...programs.map((p) => p.order)) + 1
    const id = await db.programs.add({ name, order, inRotation: true, days: [{ id: uid(), name: 'День 1', exercises: [] }] })
    go(`/programs/${id}`)
  }

  const move = async (p: Program, dir: -1 | 1) => {
    const i = programs.findIndex((x) => x.id === p.id)
    const other = programs[i + dir]
    if (!other) return
    await db.transaction('rw', db.programs, async () => {
      await db.programs.update(p.id!, { order: other.order })
      await db.programs.update(other.id!, { order: p.order })
    })
  }

  if (!saved)
    return (
      <>
        <Header title="Тренировки" />
        <Page><Skeleton heights={[40, 110, 110]} /></Page>
      </>
    )

  return (
    <>
      <Header title="Тренировки" right={<Button variant="ghost" onClick={() => go('/exercises')}>Упражнения</Button>} />
      <Page flip={programs.map((p) => p.id).join()}>
        {!active && (
          <Button className="flex min-h-14 w-full items-center justify-center gap-2 bg-card text-lg shadow-soft" onClick={() => start()}><PlusIcon size={22} />Начать тренировку без программы</Button>
        )}
        <SectionTitle>Программы</SectionTitle>
        <p className="px-1 text-sm text-muted">
          {active ? 'Тренировка уже начата. Завершите её, чтобы начать другую.' : 'Нажмите на день, чтобы начать тренировку, или на название, чтобы изменить программу. Программы чередуются сверху вниз.'}
        </p>
        {programs.map((p, i) => (
          <Card key={p.id} flip={p.id}>
            <div className="flex items-center gap-2">
              <button className="tap-soft min-w-0 flex-1 text-left" onClick={() => go(`/programs/${p.id}`)}>
                <p className="text-xl font-bold tracking-tight">{p.name}</p>
                <span className="text-sm text-muted">
                  {p.days.length ? `${p.days.length} ${plural(p.days.length, 'день', 'дня', 'дней')}` : 'нет дней'}
                  {!p.inRotation && <span className="text-warn"> · вне ротации</span>}
                  <span className="text-accent"> · Изменить</span>
                </span>
              </button>
              <div className="flex flex-col">
                <IconButton label="Выше" disabled={i === 0} className="text-muted" onClick={() => move(p, -1)}><UpIcon /></IconButton>
                <IconButton label="Ниже" disabled={i === programs.length - 1} className="text-muted" onClick={() => move(p, 1)}><DownIcon /></IconButton>
              </div>
            </div>
            {p.days.length > 0 && (
              <div className="mt-3 space-y-2">
                {p.days.map((d) => (
                  <button key={d.id} disabled={active} onClick={() => start(p.id, d.id)} className="tap-soft flex min-h-13 w-full items-center gap-3 rounded-2xl bg-card2 px-4 text-left disabled:opacity-60">
                    <span className="min-w-0 flex-1 font-semibold">{d.name}</span>
                    <span className="text-sm text-muted">{d.exercises.length} упр</span>
                    {!active && <PlayIcon size={18} className="shrink-0 text-accent" />}
                  </button>
                ))}
              </div>
            )}
          </Card>
        ))}
        {!programs.length && <Empty icon={<DumbbellIcon size={30} />} title="Программ пока нет">Создайте первую программу и добавьте в неё дни и упражнения.</Empty>}
        <Button variant="primary" className="w-full" onClick={create}>+ Новая программа</Button>
      </Page>
    </>
  )
}
