import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import type { Session } from '../db/types'
import { useSettings } from '../db/settings'
import { startWorkout } from '../db/workout'
import { clearDemoData } from '../db/seed'
import { exportJSON } from '../db/backup'
import { isFresh, useBackupState } from '../cloud/backup'
import { HomeBackup } from '../components/CloudBackup'
import { nextInRotation } from '../lib/rotation'
import { sessionSetCount, sessionVolume } from '../lib/stats'
import { DAY, dayKey, fmtDate, fmtDuration, weekStart } from '../lib/dates'
import { Button, Card, Empty, Header, Page, Rolling, SectionTitle, Sheet, Skeleton, tons } from '../components/ui'
import { Brand } from '../components/Brand'
import { FreshRecap, RecapSection } from '../components/RecapCards'
import { confirmDialog } from '../components/dialog'
import { CalendarIcon, CheckIcon, DumbbellIcon, NextIcon, PlayIcon } from '../components/icons'
import { go } from '../router'

export function HomeScreen() {
  const settings = useSettings()
  const savedPrograms = useLiveQuery(() => db.programs.orderBy('order').toArray(), [])
  const savedSessions = useLiveQuery(() => db.sessions.orderBy('startedAt').reverse().toArray(), [])
  const programs = savedPrograms ?? []
  const sessions = savedSessions ?? []
  const [choose, setChoose] = useState(false)
  const active = sessions.find((s) => s.status === 'active')
  const done = sessions.filter((s) => s.status === 'done')
  const next = nextInRotation(programs, sessions)
  const hasDemo = programs.some((p) => p.isDemo) || sessions.some((s) => s.isDemo)
  const cloudCopy = useBackupState()
  const needBackup = cloudCopy !== undefined && !isFresh(cloudCopy) && done.length > 0 && (!settings.lastBackupAt || Date.now() - settings.lastBackupAt > 14 * DAY)

  const start = async (programId?: number, dayId?: string) => {
    await startWorkout(programId, dayId)
    go('/workout')
  }

  if (!savedPrograms || !savedSessions)
    return (
      <>
        <Header title={<Brand />} />
        <Page><Skeleton heights={[220, 132, 76, 76]} /></Page>
      </>
    )

  return (
    <>
      <Header title={<Brand />} />
      <Page>
        {active ? (
          <Card className="hero p-5">
            <p className="flex items-center gap-2 text-sm font-medium text-muted"><span className="h-2 w-2 rounded-full bg-accent" />Тренировка начата</p>
            <p className="mt-1 mb-4 text-3xl font-bold tracking-tight">{active.dayName || 'Свободная тренировка'}</p>
            <Button variant="primary" className="flex min-h-14 w-full items-center justify-center gap-2 text-lg" onClick={() => go('/workout')}><PlayIcon size={20} />Продолжить</Button>
          </Card>
        ) : (
          <Card className="hero p-5">
            {next ? (
              <>
                <p className="text-sm font-medium text-muted">Следующая по программе</p>
                <p className="mt-1 text-3xl font-bold tracking-tight">{next.dayName}</p>
                <p className="mb-4 text-muted">{next.programName}</p>
                <Button variant="primary" className="flex min-h-14 w-full items-center justify-center gap-2 text-lg" onClick={() => start(next.programId, next.dayId)}><PlayIcon size={20} />Начать тренировку</Button>
              </>
            ) : (
              <>
                <p className="text-2xl font-bold tracking-tight">Создайте программу</p>
                <p className="mt-1 mb-4 text-muted">В ротации нет программ. Создайте программу или начните тренировку без неё.</p>
                <Button variant="primary" className="min-h-14 w-full text-lg" onClick={() => go('/programs')}>К тренировкам</Button>
              </>
            )}
            <div className="mt-2 flex gap-2">
              <Button className="flex-1" onClick={() => setChoose(true)}>Другой день</Button>
              <Button className="flex-1" onClick={() => start()}>Без программы</Button>
            </div>
          </Card>
        )}

        <HomeBackup workouts={done.filter((s) => !s.isDemo).length}>
          {needBackup && (
            <Card className="ring-1 ring-warn/50">
              <p className="mb-3 text-sm">
                {settings.lastBackupAt ? `Последняя резервная копия: ${fmtDate(settings.lastBackupAt)}.` : 'Резервная копия ещё не создана.'} Данные хранятся только на этом телефоне, рекомендуем сохранить копию.
              </p>
              <Button className="w-full" onClick={exportJSON}>Скачать резервную копию</Button>
            </Card>
          )}
        </HomeBackup>
        <FreshRecap sessions={done} />
        {done.length > 0 && <WeekCard sessions={done} />}

        {hasDemo && (
          <Card>
            <p className="mb-3 text-sm text-muted">Показаны демонстрационные данные: программа и полтора месяца истории для примера.</p>
            <Button
              className="w-full"
              onClick={async () => {
                if (await confirmDialog('Удалить демонстрационные данные?', { text: 'Будут удалены программа и история, созданные для примера.', ok: 'Удалить', danger: true })) await clearDemoData()
              }}
            >
              Удалить демонстрационные данные
            </Button>
          </Card>
        )}

        <RecapSection sessions={done} />

        <SectionTitle>История</SectionTitle>
        {done.slice(0, 30).map((s) => (
          <Card key={s.id} onClick={() => go(`/history/${s.id}`)} className="flex items-center gap-3">
            <DateBadge ts={s.startedAt} />
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{s.dayName ?? 'Тренировка'}</p>
              <p className="text-sm text-muted">
                {s.exercises.length} упр · {sessionSetCount(s)} подх · {tons(sessionVolume(s))}
                {s.finishedAt ? ` · ${fmtDuration(s.finishedAt - s.startedAt)}` : ''}
              </p>
            </div>
            <NextIcon size={20} className="shrink-0 text-muted" />
          </Card>
        ))}
        {!done.length && <Empty icon={<CalendarIcon size={30} />} title="История пуста">Здесь будут отображаться завершённые тренировки.</Empty>}
      </Page>

      <Sheet open={choose} onClose={() => setChoose(false)} title="Выберите день">
        {programs.map((p) => (
          <div key={p.id} className="space-y-2">
            <p className="text-sm text-muted">{p.name}</p>
            {p.days.map((d) => (
              <Button key={d.id} className="flex min-h-14 w-full items-center justify-between text-left" onClick={() => start(p.id, d.id)}>
                <span className="font-semibold">{d.name}</span> <span className="text-sm text-muted">{d.exercises.length} упр</span>
              </Button>
            ))}
          </div>
        ))}
        {!programs.length && <Empty icon={<DumbbellIcon size={30} />} title="Программ пока нет" />}
      </Sheet>
    </>
  )
}

function DateBadge({ ts }: { ts: number }) {
  const d = new Date(ts)
  return (
    <div className="flex h-13 w-13 shrink-0 flex-col items-center justify-center rounded-2xl bg-card2" title={fmtDate(ts)}>
      <span className="text-lg leading-tight font-bold tabular-nums">{d.getDate()}</span>
      <span className="text-xs leading-tight text-muted">{d.toLocaleDateString('ru-RU', { month: 'short' }).replace('.', '')}</span>
    </div>
  )
}

/** This week at a glance: training days, count and tonnage */
function WeekCard({ sessions }: { sessions: Session[] }) {
  const from = weekStart(Date.now())
  const week = sessions.filter((s) => s.startedAt >= from)
  const trained = new Set(week.map((s) => dayKey(s.startedAt)))
  const today = dayKey(Date.now())
  return (
    <Card>
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <p className="font-semibold">Эта неделя</p>
        <p className="text-sm text-muted">
          тренировок <Rolling intro text={String(week.length)} className="font-semibold text-fg" /> · <Rolling intro text={tons(week.reduce((a, s) => a + sessionVolume(s), 0))} className="font-semibold text-fg" />
        </p>
      </div>
      <div className="grid grid-cols-7 gap-1.5 text-center text-xs font-medium text-muted">
        {['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'].map((l, i) => {
          const d = new Date(from)
          d.setDate(d.getDate() + i)
          const key = dayKey(d)
          const on = trained.has(key)
          return (
            <div key={l} className={key === today ? 'text-accent' : ''}>
              <span className="sr-only">{on ? 'была тренировка' : ''}</span>
              <div className={`mb-1 flex h-9 items-center justify-center rounded-xl ${on ? 'bg-accent text-on-accent' : key === today ? 'bg-card2 ring-2 ring-accent/60' : 'bg-card2'}`}>
                {on && <CheckIcon size={18} strokeWidth={3} />}
              </div>
              {l}
            </div>
          )
        })}
      </div>
    </Card>
  )
}
