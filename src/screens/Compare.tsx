import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useRemote } from '../cloud/remoteData'
import { getHistory, getProfile, type Profile } from '../cloud/social'
import { buildMyTraining } from '../cloud/training'
import { DuoLines, SERIES } from '../components/charts'
import { ChartIcon, LockIcon, NextIcon } from '../components/icons'
import { Avatar, personName } from '../components/social/Avatar'
import { Problem, SocialGate, StaleNote, type Me } from '../components/social/states'
import { Card, Empty, Header, Page, SectionTitle, Segmented, Skeleton, kg, tons } from '../components/ui'
import { MUSCLE_LABELS } from '../db/types'
import { DAY, fmtDate } from '../lib/dates'
import { best, exerciseLines, pairUp, totals, type ExerciseLine, type History, type Metric, type Pair } from '../lib/training'
import { go } from '../router'

type Period = '3m' | 'year' | 'all'
const PERIODS: [Period, string][] = [['3m', '3 месяца'], ['year', 'Год'], ['all', 'Всё время']]
const DAYS: Record<Period, number> = { '3m': 91, year: 365, all: Infinity }
let chosen: Period = 'all' // the same period on the list and inside an exercise
const fromDate = (p: Period) => (p === 'all' ? 0 : Date.now() - DAYS[p] * DAY)
const METRIC: Record<Metric, string> = { e1rm: '1ПМ', weight: 'Вес', volume: 'Объём', reps: 'Повторы' }
const show = (v: number, m: Metric) => (!v ? '—' : m === 'volume' ? tons(v) : m === 'reps' ? `${v} повт` : `${kg(v)} кг`)

function useBoth(id: string) {
  const mine = useLiveQuery(async () => (await buildMyTraining(true)).history, [])
  const theirs = useRemote(`training:${id}:history`, () => getHistory(id))
  const person = useRemote(`person:head:${id}`, () => getProfile(id))
  return { mine, theirs, person: person.data }
}

/** Me against another person: totals and every exercise we both do */
export function CompareScreen({ id, exercise }: { id: string; exercise?: string }) {
  return (
    <>
      <Header title="Сравнение" backBtn />
      <SocialGate>{(me) => <Body id={id} me={me} exercise={exercise} />}</SocialGate>
    </>
  )
}

function Body({ id, me, exercise }: { id: string; me: Me; exercise?: string }) {
  const { mine, theirs, person } = useBoth(id)
  const [period, setPeriod] = useState(chosen)
  const from = useMemo(() => fromDate(period), [period])
  const pairs = useMemo(() => (mine && theirs.data ? pairUp(exerciseLines(mine, from), exerciseLines(theirs.data, from)) : null), [mine, theirs.data, from])
  if (theirs.data === null) return <Page><Empty icon={<LockIcon size={30} />} title="История не открыта">{person ? personName(person) : 'Участник'} пока не открывает историю тренировок. Она включается в профиле.</Empty></Page>
  if (!theirs.data || !mine || !person || !pairs)
    return <Page>{theirs.error ? <Problem error={theirs.error} onRetry={theirs.reload} /> : <Skeleton heights={[190, 90, 90, 90]} />}</Page>
  const pick = (
    <Segmented value={period} onChange={(p) => { chosen = p; setPeriod(p) }} options={PERIODS} />
  )
  const names: [string, string] = ['Вы', personName(person)]
  if (exercise !== undefined) return <One key={exercise} pair={pairs.find((p) => p.key === exercise)} names={names} pick={pick} period={period} />
  return (
    <Page>
      <StaleNote error={theirs.error} />
      {pick}
      <Totals mine={totals(mine, from)} theirs={totals(theirs.data, from)} me={me.profile} person={person} />
      <SectionTitle>Общие упражнения{pairs.length ? ` (${pairs.length})` : ''}</SectionTitle>
      {pairs.map((p) => <PairCard key={p.key} pair={p} names={names} onClick={() => go(`/u/${id}/compare/${encodeURIComponent(p.key)}`)} />)}
      {!pairs.length && <Empty icon={<ChartIcon size={30} />} title="Общих упражнений нет">Сравниваются упражнения с одинаковым названием. Выберите более длительный период.</Empty>}
      <Others mine={mine} theirs={theirs.data} from={from} pairs={pairs} name={names[1]} />
    </Page>
  )
}

function Totals({ mine, theirs, me, person }: { mine: ReturnType<typeof totals>; theirs: ReturnType<typeof totals>; me: Profile; person: Profile }) {
  const rows: [string, number, number, (v: number) => string][] = [
    ['тренировок', mine.workouts, theirs.workouts, String],
    ['часов', mine.min / 60, theirs.min / 60, (v) => String(Math.round(v))],
    ['поднято', mine.volume, theirs.volume, tons],
  ]
  const side = (p: Profile, name: string, i: number) => (
    <div className="flex min-w-0 flex-col items-center gap-1.5">
      <span className="rounded-full p-0.5" style={{ background: SERIES[i] }}><span className="block rounded-full bg-card p-0.5"><Avatar person={p} size={60} /></span></span>
      <span className="w-full truncate text-center font-semibold">{name}</span>
    </div>
  )
  return (
    <Card className="hero grid grid-cols-[1fr_auto_1fr] items-center gap-x-2 gap-y-2.5">
      {side(me, 'Вы', 0)}
      <span />
      {side(person, personName(person), 1)}
      {rows.map(([label, a, b, f]) => (
        <div key={label} className="col-span-3 grid grid-cols-subgrid items-baseline text-center">
          <span className={`text-xl tabular-nums ${a >= b ? 'font-bold' : 'text-muted'}`}>{f(a)}</span>
          <span className="text-sm text-muted">{label}</span>
          <span className={`text-xl tabular-nums ${b >= a ? 'font-bold' : 'text-muted'}`}>{f(b)}</span>
        </div>
      ))}
    </Card>
  )
}

/** Two bars of one measure; the longer one is always full width */
function Duel({ values, names, metric }: { values: [number, number]; names: [string, string]; metric: Metric }) {
  const max = Math.max(...values, 1)
  return (
    <span className="block space-y-1.5">
      {values.map((v, i) => (
        <span key={i} className="grid grid-cols-[5rem_1fr_5rem] items-center gap-2 text-sm">
          <span className="truncate text-muted">{names[i]}</span>
          <span className="h-2 rounded-full bg-card2"><span className="block h-2 rounded-full" style={{ width: `${(v / max) * 100}%`, background: SERIES[i] }} /></span>
          <span className={`text-right tabular-nums ${v === max ? 'font-bold' : 'text-muted'}`}>{show(v, metric)}</span>
        </span>
      ))}
    </span>
  )
}

function PairCard({ pair, names, onClick }: { pair: Pair; names: [string, string]; onClick: () => void }) {
  const m: Metric = pair.bodyweight ? 'reps' : 'e1rm'
  return (
    <Card onClick={onClick} className="space-y-2.5">
      <span className="flex items-center gap-2">
        <span className="min-w-0 flex-1"><span className="block leading-snug font-semibold break-words">{pair.name}</span><span className="block text-sm text-muted">{MUSCLE_LABELS[pair.muscle]} · {pair.bodyweight ? 'повторов за подход' : 'расчётный 1ПМ'}</span></span>
        <NextIcon size={20} className="shrink-0 text-muted" />
      </span>
      <Duel values={[best(pair.mine, m), best(pair.theirs, m)]} names={names} metric={m} />
    </Card>
  )
}

/** What cannot be compared, so that it does not look lost */
function Others({ mine, theirs, from, pairs, name }: { mine: History; theirs: History; from: number; pairs: Pair[]; name: string }) {
  const rest = (h: History, side: 'mine' | 'theirs') => {
    const taken = new Set(pairs.map((p) => p[side].key))
    return exerciseLines(h, from).filter((l) => !taken.has(l.key)).sort((a, b) => b.points.length - a.points.length).slice(0, 12)
  }
  const block = (title: string, list: ExerciseLine[]) =>
    list.length > 0 && (
      <Card>
        <p className="mb-1 font-semibold">{title}</p>
        {list.map((l) => (
          <p key={l.key} className="flex justify-between gap-3 py-0.5 text-sm"><span className="min-w-0 break-words text-muted">{l.name}</span><span className="shrink-0 tabular-nums">{show(best(l, best(l, 'weight') ? 'weight' : 'reps'), best(l, 'weight') ? 'weight' : 'reps')}</span></p>
        ))}
      </Card>
    )
  return (
    <>
      {block('Только у вас', rest(mine, 'mine'))}
      {block(`Только у ${name}`, rest(theirs, 'theirs'))}
    </>
  )
}

function One({ pair, names, pick, period }: { pair?: Pair; names: [string, string]; pick: React.ReactNode; period: Period }) {
  const [metric, setMetric] = useState<Metric>(pair?.bodyweight ? 'reps' : 'e1rm')
  if (!pair) return <Page>{pick}<Empty icon={<ChartIcon size={30} />} title="Нет данных за этот период">Один из участников не выполнял это упражнение.</Empty></Page>
  const metrics: Metric[] = pair.bodyweight ? ['reps'] : ['e1rm', 'weight', 'volume', 'reps']
  const line = (l: ExerciseLine) => l.points.map((p) => ({ date: p.date, value: Math.round(p[metric] * 10) / 10 }))
  return (
    <Page>
      <h2 className="px-1 text-2xl leading-snug font-bold tracking-tight break-words">{pair.name}</h2>
      {pick}
      <Card className="space-y-3">
        {metrics.length > 1 && <Segmented value={metric} onChange={setMetric} options={metrics.map((m) => [m, METRIC[m]])} />}
        <DuoLines a={line(pair.mine)} b={line(pair.theirs)} names={names} unit={metric === 'reps' ? ' повт' : ' кг'} id={metric + period} />
        <div className="flex justify-center gap-5 text-sm text-muted">
          {names.map((n, i) => <span key={i} className="flex min-w-0 items-center gap-1.5"><span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: SERIES[i] }} /><span className="truncate">{n}</span></span>)}
        </div>
      </Card>
      <Card className="space-y-4">
        {metrics.map((m) => (
          <div key={m}>
            <p className="mb-1.5 font-semibold">{{ e1rm: 'Расчётный максимум (1ПМ)', weight: 'Самый тяжёлый подход', volume: 'Лучший объём за тренировку', reps: 'Больше всего повторов' }[m]}</p>
            <Duel values={[best(pair.mine, m), best(pair.theirs, m)]} names={names} metric={m} />
          </div>
        ))}
      </Card>
      <Card>
        {[pair.mine, pair.theirs].map((l, i) => (
          <p key={i} className="flex justify-between gap-3 py-1 text-sm"><span className="truncate text-muted">{names[i]}: тренировок {l.points.length}</span><span className="shrink-0">последняя {fmtDate(l.points.at(-1)!.date)}</span></p>
        ))}
      </Card>
    </Page>
  )
}
