import { useEffect, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { MUSCLE_LABELS } from '../db/types'
import { getSettings, updateSettings } from '../db/settings'
import { Card, Empty, Header, Page, Rolling, SectionTitle, Skeleton, kg, tons } from '../components/ui'
import { CalendarIcon, FlameIcon, TrophyIcon } from '../components/icons'
import { RecapRow } from '../components/RecapCards'
import { buildRecap, isFinished, parsePeriod, periodTitle, recapPeriods, type Period, type Recap } from '../lib/recap'
import { pctChange } from '../lib/stats'
import { plural } from '../lib/plural'
import { dayKey, fmtDuration, fmtShort } from '../lib/dates'
import { go } from '../router'

const workouts = (n: number) => plural(n, 'тренировка', 'тренировки', 'тренировок')

/** All reports, newest first */
export function RecapList() {
  const sessions = useLiveQuery(() => db.sessions.where('status').equals('done').toArray(), [])
  const periods = recapPeriods(sessions ?? [])
  return (
    <>
      <Header title="Отчёты" backBtn />
      <Page>
        {!sessions && <Skeleton heights={[72, 72, 72]} />}
        {sessions && !periods.length && <Empty icon={<CalendarIcon size={30} />} title="Отчётов пока нет">Первый появится после первой тренировки.</Empty>}
        {sessions && periods.map((p) => <RecapRow key={p.id} period={p} sessions={sessions} />)}
      </Page>
    </>
  )
}

export function RecapScreen({ id }: { id: string }) {
  const period = parsePeriod(id)
  const data = useLiveQuery(async () => {
    const [sessions, exercises, body] = await Promise.all([db.sessions.where('status').equals('done').toArray(), db.exercises.toArray(), db.body.toArray()])
    const names = new Map(exercises.map((e) => [e.id!, e]))
    return { names, recap: period && buildRecap(period, sessions, names, body) }
  }, [id])
  const finished = !!period && isFinished(period, Date.now())

  // an opened report is no longer announced on the home screen
  useEffect(() => {
    if (!finished) return
    void getSettings().then((s) => {
      if (!s.recapSeen.includes(id)) return updateSettings({ recapSeen: [...s.recapSeen, id] })
    })
  }, [id, finished])

  return (
    <>
      <Header title={period ? periodTitle(period) : 'Отчёт'} backBtn />
      <Page>
        {!data ? (
          <Skeleton heights={[190, 110, 260, 200]} />
        ) : !period || !data.recap?.totals.count ? (
          <Empty icon={<CalendarIcon size={30} />} title="Нет данных">За этот период нет завершённых тренировок.</Empty>
        ) : (
          <Report period={period} r={data.recap} finished={finished} name={(ex) => data.names.get(ex)?.name ?? 'Упражнение'} />
        )}
      </Page>
    </>
  )
}

function Report({ period, r, finished, name }: { period: Period; r: Recap; finished: boolean; name: (exerciseId: number) => string }) {
  const before = period.kind === 'month' ? 'к прошлому месяцу' : 'к прошлому году'
  // an unfinished month would always look worse than a full one
  const delta = (cur: number, prev?: number) => (finished && prev ? pctChange(cur, prev) : null)
  // the newest weight record of every exercise
  const weights = r.prs.filter((p) => p.kind === 'weight').filter((p, i, all) => all.findIndex((x) => x.exerciseId === p.exerciseId) === i).slice(0, 5)
  const progress = r.progress.slice(0, 5)
  const top = r.muscles[0]?.volume ?? 1
  return (
    <>
      <Card className="hero p-5">
        <p className="text-sm font-medium text-muted">{finished ? (period.kind === 'year' ? 'Итоги года' : 'Итоги месяца') : 'Период не завершён, данные обновляются'}</p>
        <p className="mt-1 flex items-baseline gap-2">
          <Rolling intro text={String(r.totals.count)} className="text-6xl font-bold tracking-tight" />
          <span className="text-xl font-semibold">{workouts(r.totals.count)}</span>
        </p>
        <p className="mt-2 text-muted">
          {r.days.size} {plural(r.days.size, 'день', 'дня', 'дней')} в зале
          {r.totals.avgMs > 0 && `, в среднем ${fmtDuration(r.totals.avgMs)} за раз`}
        </p>
        <Delta value={delta(r.totals.count, r.previous?.count)} text={before} />
      </Card>

      <div className="grid grid-cols-2 gap-3">
        <Tile label="Тоннаж" value={tons(r.totals.volume)}><Delta value={delta(r.totals.volume, r.previous?.volume)} text="" /></Tile>
        <Tile label="Рабочих подходов" value={String(r.totals.sets)}><Delta value={delta(r.totals.sets, r.previous?.sets)} text="" /></Tile>
      </div>

      <Card>
        <p className="mb-3 text-lg font-semibold">{period.kind === 'month' ? 'Дни тренировок' : 'Тренировки по месяцам'}</p>
        {period.kind === 'month' ? <MonthGrid period={period} days={r.days} /> : <MonthBars months={r.months} year={period.id} />}
      </Card>

      {progress.length > 0 && (
        <>
          <SectionTitle>Прогресс в силе</SectionTitle>
          <Card className="space-y-3">
            <p className="text-sm text-muted">Расчётный максимум на 1 повтор, было и стало</p>
            {progress.map((p) => (
              <Line key={p.exerciseId} title={name(p.exerciseId)} text={`${kg(p.from)} → ${kg(p.to)} кг`} onClick={() => go(`/stats/exercise/${p.exerciseId}`)}>
                <span className="font-bold text-ok tabular-nums">+{Math.max(1, Math.round((p.to / p.from - 1) * 100))}%</span>
              </Line>
            ))}
          </Card>
        </>
      )}

      {r.prs.length > 0 && (
        <>
          <SectionTitle>Рекорды</SectionTitle>
          <Card className="space-y-3">
            <p className="flex items-center gap-2 text-sm text-muted"><TrophyIcon size={18} className="shrink-0 text-accent" />Установлено за период: {r.prs.length}.{weights.length > 0 && ' Последние рекордные веса:'}</p>
            {weights.map((p) => (
              <Line key={p.exerciseId} title={name(p.exerciseId)} text={`${fmtShort(p.date)}, раньше ${kg(p.previous)} кг`} onClick={() => go(`/history/${p.sessionId}`)}>
                <span className="font-bold tabular-nums">{kg(p.weight)} кг × {p.reps}</span>
              </Line>
            ))}
          </Card>
        </>
      )}

      {r.muscles.length > 0 && (
        <>
          <SectionTitle>Группы мышц</SectionTitle>
          <Card className="space-y-3">
            {r.muscles.map((m) => (
              <div key={m.muscle}>
                <p className="mb-1 flex justify-between gap-2 text-sm"><span className="font-medium">{MUSCLE_LABELS[m.muscle]}</span><span className="text-muted tabular-nums">{tons(m.volume)} · {Math.round(m.share * 100)}%</span></p>
                <div className="h-2 rounded-full bg-card2"><div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(2, (m.volume / top) * 100)}%` }} /></div>
              </div>
            ))}
          </Card>
        </>
      )}

      <SectionTitle>Дополнительно</SectionTitle>
      <Card className="space-y-3">
        {r.best && (
          <Line title="Самая тяжёлая тренировка" text={`${r.best.session.dayName ?? 'Тренировка'}, ${fmtShort(r.best.session.startedAt)}`} onClick={() => go(`/history/${r.best!.session.id}`)}>
            <span className="font-bold tabular-nums">{tons(r.best.volume)}</span>
          </Line>
        )}
        {r.favorite && (
          <Line title="Самое частое упражнение" text={name(r.favorite.exerciseId)}>
            <span className="flex items-center gap-1 font-bold tabular-nums"><FlameIcon size={18} className="text-accent" />{r.favorite.sets} {plural(r.favorite.sets, 'подход', 'подхода', 'подходов')}</span>
          </Line>
        )}
        {r.bodyWeight && (
          <Line title="Вес тела" text={`${kg(r.bodyWeight.from)} → ${kg(r.bodyWeight.to)} кг`}>
            <span className="font-bold tabular-nums">{r.bodyWeight.to > r.bodyWeight.from ? '+' : r.bodyWeight.to < r.bodyWeight.from ? '−' : ''}{kg(Math.abs(r.bodyWeight.to - r.bodyWeight.from))} кг</span>
          </Line>
        )}
      </Card>
    </>
  )
}

function Delta({ value, text }: { value: number | null; text: string }) {
  if (value === null) return null
  return (
    <p className="mt-1 text-sm text-muted">
      <span className={`font-semibold ${value > 0 ? 'text-ok' : value < 0 ? 'text-danger' : ''}`}>{value > 0 ? '▲' : value < 0 ? '▼' : '='} {Math.abs(value)}%</span> {text}
    </p>
  )
}

function Tile({ label, value, children }: { label: string; value: string; children: ReactNode }) {
  return (
    <Card>
      <p className="text-sm text-muted">{label}</p>
      <Rolling intro text={value} className="text-2xl font-bold tracking-tight" />
      {children}
    </Card>
  )
}

function Line({ title, text, onClick, children }: { title: string; text: string; onClick?: () => void; children: ReactNode }) {
  const inner = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{title}</span>
        <span className="block text-sm text-muted">{text}</span>
      </span>
      <span className="shrink-0">{children}</span>
    </>
  )
  const cls = 'flex min-h-12 w-full items-center gap-3 text-left'
  return onClick ? <button className={`tap-soft no-press ${cls}`} onClick={onClick}>{inner}</button> : <div className={cls}>{inner}</div>
}

function MonthGrid({ period, days }: { period: Period; days: Map<string, number> }) {
  const first = new Date(period.from)
  const count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
  const today = dayKey(Date.now())
  return (
    <div className="grid grid-cols-7 gap-1.5 text-center text-sm">
      {['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'].map((d) => <span key={d} className="text-xs text-muted">{d}</span>)}
      {Array.from({ length: count }, (_, i) => {
        const key = dayKey(new Date(first.getFullYear(), first.getMonth(), i + 1))
        const on = days.has(key)
        return (
          <span
            key={key}
            style={i === 0 ? { gridColumnStart: ((first.getDay() + 6) % 7) + 1 } : undefined}
            className={`flex h-10 items-center justify-center rounded-xl tabular-nums ${on ? 'bg-accent font-bold text-on-accent' : 'bg-card2 text-muted'} ${key === today ? 'ring-2 ring-accent/60' : ''}`}
          >
            {i + 1}{on && <span className="sr-only">, тренировка</span>}
          </span>
        )
      })}
    </div>
  )
}

function MonthBars({ months, year }: { months: number[]; year: string }) {
  const max = Math.max(...months)
  return (
    <div className="grid grid-cols-12 gap-1 text-center text-[11px] text-muted">
      {months.map((n, i) => (
        <button key={i} disabled={!n} onClick={() => go(`/recap/${year}-${String(i + 1).padStart(2, '0')}`)} aria-label={`${new Date(2000, i).toLocaleDateString('ru-RU', { month: 'long' })}: ${n} ${workouts(n)}`}>
          <span className="flex h-32 flex-col justify-end gap-1">
            {n > 0 && <span className="font-semibold text-fg tabular-nums">{n}</span>}
            <span className={`rounded-t-md ${n ? 'bg-accent' : 'bg-card2'}`} style={{ height: n ? `${(n / max) * 80}%` : 3 }} />
          </span>
          <span className="mt-1 block">{new Date(2000, i).toLocaleDateString('ru-RU', { month: 'short' }).slice(0, 3)}</span>
        </button>
      ))}
    </div>
  )
}
