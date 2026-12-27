import { useMemo, useState } from 'react'
import type { Post, Profile } from '../../cloud/social'
import { lastWeeks, type Overview } from '../../lib/training'
import { fmtDuration } from '../../lib/dates'
import { plural } from '../../lib/plural'
import { go } from '../../router'
import { WeekBars } from '../charts'
import { NextIcon } from '../icons'
import { Card, SectionTitle, Segmented, Sheet, tons } from '../ui'
import { Avatar } from './Avatar'
import { RemoteImage } from './RemoteImage'

/** Latest photos from the posts, edge to edge like a film strip */
export function PhotoStrip({ posts }: { posts: Post[] }) {
  const photos = posts.flatMap((p) => p.photo_paths.map((path) => ({ path, post: p.id }))).slice(0, 12)
  if (!photos.length) return null
  return (
    <div className="no-scrollbar -mx-3 flex snap-x gap-0.5 overflow-x-auto">
      {photos.map((p) => (
        <button key={p.path} className="no-press w-[24.6%] shrink-0 snap-start" aria-label="Открыть пост с фото" onClick={() => go(`/post/${p.post}`)}>
          <RemoteImage bucket="posts" path={p.path} alt="" className="aspect-square" />
        </button>
      ))}
    </div>
  )
}

type Measure = 'min' | 'volume' | 'n'
export function WeeksCard({ overview }: { overview: Overview }) {
  const [m, setM] = useState<Measure>('min')
  const weeks = useMemo(() => lastWeeks(overview, 12), [overview])
  const text = (v: number) => (m === 'min' ? (v ? fmtDuration(v * 60000) : '0 ч') : m === 'volume' ? tons(v) : `${v} ${plural(v, 'тренировка', 'тренировки', 'тренировок')}`)
  return (
    <Card className="space-y-3">
      <p className="text-xl font-bold tracking-tight">{text(weeks.at(-1)![m])} <span className="text-base font-medium text-muted">эта неделя</span></p>
      <WeekBars id={m} data={weeks.map((w) => ({ week: w.week, value: m === 'min' ? w.min / 60 : m === 'volume' ? w.volume / 1000 : w.n }))} axis={(v) => (m === 'min' ? `${v} ч` : m === 'volume' ? `${v} т` : String(v))} label={(week) => text(weeks.find((w) => w.week === week)?.[m] ?? 0)} />
      <Segmented value={m} onChange={setM} options={[['min', 'Время'], ['volume', 'Тоннаж'], ['n', 'Тренировки']]} />
    </Card>
  )
}

export function LinkCard({ title, text, onClick, people }: { title: string; text?: string; onClick: () => void; people?: [Profile, Profile] }) {
  return (
    <Card onClick={onClick} className="flex min-h-16 items-center gap-3 py-3!">
      {people && (
        <span className="flex shrink-0">
          <Avatar person={people[0]} size={40} />
          <span className="-ml-3 rounded-full ring-2 ring-card"><Avatar person={people[1]} size={40} /></span>
        </span>
      )}
      <span className="min-w-0 flex-1"><span className="block text-lg font-semibold">{title}</span>{text && <span className="block text-sm text-muted">{text}</span>}</span>
      <NextIcon size={20} className="shrink-0 text-muted" />
    </Card>
  )
}

export function Programs({ programs }: { programs: Overview['programs'] }) {
  const [open, setOpen] = useState<number | null>(null)
  // the name stays on the sheet while it slides away
  const [shown, setShown] = useState(0)
  if (!programs.length) return null
  const p = programs[shown]
  return (
    <>
      <SectionTitle>Программы</SectionTitle>
      <div className="no-scrollbar -mx-3 flex snap-x scroll-px-3 gap-2 overflow-x-auto px-3 pb-1">
        {programs.map((x, i) => (
          <button key={i} className={`tap-soft no-press min-h-28 shrink-0 snap-start rounded-3xl bg-card p-4 text-left align-top shadow-soft ${programs.length === 1 ? 'w-full' : 'w-[46%]'}`} onClick={() => { setShown(i); setOpen(i) }}>
            <span className="flex h-full flex-col justify-between gap-2">
              <span className="line-clamp-2 text-lg leading-snug font-semibold break-words">{x.name}</span>
              <span className="line-clamp-2 text-sm text-muted">{x.days.length > 1 ? x.days.map((d) => d.name).join(', ') : `${x.days[0]?.exercises.length ?? 0} упр.`}</span>
            </span>
          </button>
        ))}
      </div>
      <Sheet open={open !== null} onClose={() => setOpen(null)} title={p?.name ?? ''}>
        {p?.days.map((d, i) => (
          <div key={i} className="rounded-2xl bg-card2 px-4 py-3">
            <p className="mb-1 font-semibold">{d.name}</p>
            {d.exercises.map((e, k) => (
              <p key={k} className="flex justify-between gap-3 py-0.5 text-sm">
                <span className="min-w-0 break-words">{e.superset ? `${e.superset}. ` : ''}{e.name}</span>
                <span className="shrink-0 text-muted tabular-nums">{e.sets} × {e.reps[0] === e.reps[1] ? e.reps[0] : `${e.reps[0]}–${e.reps[1]}`}</span>
              </p>
            ))}
          </div>
        ))}
      </Sheet>
    </>
  )
}
