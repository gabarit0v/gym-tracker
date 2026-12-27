import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import type { Program } from '../db/types'
import { Button, Card, Empty, Header, IconButton, Page, Skeleton } from '../components/ui'
import { promptDialog } from '../components/dialog'
import { DownIcon, DumbbellIcon, UpIcon } from '../components/icons'
import { uid } from '../lib/id'
import { go } from '../router'

export function ProgramsScreen() {
  const saved = useLiveQuery(() => db.programs.orderBy('order').toArray(), [])
  const programs = saved ?? []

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
        <Header title="Программы" />
        <Page><Skeleton heights={[40, 110, 110]} /></Page>
      </>
    )

  return (
    <>
      <Header title="Программы" right={<Button variant="ghost" onClick={() => go('/exercises')}>Упражнения</Button>} />
      <Page flip={programs.map((p) => p.id).join()}>
        <p className="px-1 text-sm text-muted">
          Ротация идёт сверху вниз по всем дням программ с галочкой «в ротации». Порядок меняется стрелками.
        </p>
        {programs.map((p, i) => (
          <Card key={p.id} flip={p.id}>
            <div className="flex items-center gap-2">
              <button className="tap-soft min-w-0 flex-1 text-left" onClick={() => go(`/programs/${p.id}`)}>
                <p className="text-xl font-bold tracking-tight">{p.name}</p>
                <span className="mt-2 flex flex-wrap gap-1.5 text-sm">
                  {p.days.map((d) => <span key={d.id} className="rounded-full bg-card2 px-3 py-1">{d.name}</span>)}
                  {!p.days.length && <span className="text-muted">нет дней</span>}
                  {!p.inRotation && <span className="rounded-full bg-warn/12 px-3 py-1 text-warn">вне ротации</span>}
                </span>
              </button>
              <div className="flex flex-col">
                <IconButton label="Выше" disabled={i === 0} className="text-muted" onClick={() => move(p, -1)}><UpIcon /></IconButton>
                <IconButton label="Ниже" disabled={i === programs.length - 1} className="text-muted" onClick={() => move(p, 1)}><DownIcon /></IconButton>
              </div>
            </div>
          </Card>
        ))}
        {!programs.length && <Empty icon={<DumbbellIcon size={30} />} title="Программ пока нет">Создай первую: дни, упражнения и порядок настроишь дальше.</Empty>}
        <Button variant="primary" className="w-full" onClick={create}>+ Новая программа</Button>
      </Page>
    </>
  )
}
