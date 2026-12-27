import { useState } from 'react'
import { useRemote } from '../cloud/remoteData'
import { getHistory } from '../cloud/social'
import { CalendarIcon, DownIcon, LockIcon } from '../components/icons'
import { Problem, SocialGate, StaleNote } from '../components/social/states'
import { Button, Card, Empty, Header, Page, SectionTitle, Skeleton, tons } from '../components/ui'
import { fmtDate, fmtDuration } from '../lib/dates'
import { setText } from '../lib/postSummary'
import { workoutVolume, type History } from '../lib/training'

const STEP = 20
const month = (d: number) => {
  const s = new Date(d).toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' }).replace(/\s*г\.$/, '')
  return s[0].toUpperCase() + s.slice(1)
}

/** Every past workout of a person who shows the history */
export function PersonHistoryScreen({ id }: { id: string }) {
  return (
    <>
      <Header title="Прошлые тренировки" backBtn />
      <SocialGate>{() => <List id={id} />}</SocialGate>
    </>
  )
}

function List({ id }: { id: string }) {
  const { data, error, reload } = useRemote(`training:${id}:history`, () => getHistory(id))
  const [count, setCount] = useState(STEP)
  if (data === undefined) return <Page>{error ? <Problem error={error} onRetry={reload} /> : <Skeleton heights={[84, 84, 84, 84]} />}</Page>
  if (!data) return <Page><Empty icon={<LockIcon size={30} />} title="История не открыта" /></Page>
  const list = data.workouts.slice(0, count)
  return (
    <Page>
      <StaleNote error={error} />
      {!list.length && <Empty icon={<CalendarIcon size={30} />} title="Тренировок ещё нет" />}
      {list.map((w, i) => (
        <div key={`${w.d}-${i}`} className="space-y-3">
          {(!i || month(w.d) !== month(list[i - 1].d)) && <SectionTitle>{month(w.d)}</SectionTitle>}
          <Workout w={w} exercises={data.exercises} />
        </div>
      ))}
      {count < data.workouts.length && <Button className="w-full" onClick={() => setCount(count + STEP)}>Показать ещё</Button>}
    </Page>
  )
}

function Workout({ w, exercises }: { w: History['workouts'][number]; exercises: History['exercises'] }) {
  const [open, setOpen] = useState(false)
  return (
    <Card>
      <button className="no-press flex min-h-12 w-full items-center gap-3 text-left" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-lg font-semibold">{w.t || 'Тренировка'}</span>
          <span className="block text-sm text-muted">{fmtDate(w.d)}{w.m ? ` · ${fmtDuration(w.m * 60000)}` : ''} · {tons(workoutVolume(w))}</span>
        </span>
        <DownIcon size={20} className={`t-spring shrink-0 text-muted ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="rise mt-3 space-y-3">
          {w.e.map(([i, sets], k) => (
            <div key={k}>
              <p className="font-semibold break-words">{exercises[i].name}</p>
              <p className="text-sm text-muted tabular-nums">{sets.map((s) => `${s[2] === 'w' ? 'разм. ' : s[2] === 'd' ? 'дроп ' : ''}${setText({ w: s[0], r: s[1] })}`).join(', ')}</p>
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}
