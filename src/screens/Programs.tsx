import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import type { Program } from '../db/types'
import { Button, Card, Header, Page } from '../components/ui'
import { uid } from '../lib/id'
import { go } from '../router'

export function ProgramsScreen() {
  const programs = useLiveQuery(() => db.programs.orderBy('order').toArray(), [], [])

  const create = async () => {
    const name = prompt('Название программы', `Программа ${programs.length + 1}`)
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

  return (
    <>
      <Header title="Программы" right={<Button variant="ghost" onClick={() => go('/exercises')}>Упражнения</Button>} />
      <Page>
        <p className="px-1 text-sm text-muted">
          Ротация идёт сверху вниз по всем дням программ с галочкой «в ротации». Порядок меняется стрелками.
        </p>
        {programs.map((p, i) => (
          <Card key={p.id}>
            <div className="flex items-center gap-2">
              <button className="flex-1 text-left" onClick={() => go(`/programs/${p.id}`)}>
                <p className="text-lg font-semibold">{p.name}</p>
                <p className="text-sm text-muted">
                  {p.days.map((d) => d.name).join(' · ') || 'нет дней'}
                  {!p.inRotation && ' · вне ротации'}
                </p>
              </button>
              <div className="flex flex-col">
                <button disabled={i === 0} className="h-9 w-10 rounded text-muted disabled:opacity-20" onClick={() => move(p, -1)} aria-label="Выше">▲</button>
                <button disabled={i === programs.length - 1} className="h-9 w-10 rounded text-muted disabled:opacity-20" onClick={() => move(p, 1)} aria-label="Ниже">▼</button>
              </div>
            </div>
          </Card>
        ))}
        <Button variant="primary" className="w-full" onClick={create}>+ Новая программа</Button>
      </Page>
    </>
  )
}
