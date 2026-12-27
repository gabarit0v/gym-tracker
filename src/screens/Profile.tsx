import type { ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { Card, Header, Page, Rolling, Skeleton, tons } from '../components/ui'
import { ChartIcon, FlameIcon, NextIcon, SlidersIcon, SparkIcon } from '../components/icons'
import { sessionVolume } from '../lib/stats'
import { weekStreak } from '../lib/recap'
import { plural } from '../lib/plural'
import { fmtDate } from '../lib/dates'
import { go } from '../router'

export function ProfileScreen() {
  const sessions = useLiveQuery(() => db.sessions.where('status').equals('done').toArray(), [])
  return (
    <>
      <Header title="Профиль" />
      <Page>
        {sessions ? <Totals sessions={sessions} /> : <Skeleton heights={[176]} />}
        <Row icon={<ChartIcon />} title="Статистика" text="Графики, рекорды, замеры тела" path="/stats" />
        <Row icon={<SparkIcon />} title="ИИ-тренер" text="Спросить про тренировки и программу" path="/ai" />
        <Row icon={<SlidersIcon />} title="Настройки" text="Оформление, таймер, бэкап, облако" path="/settings" />
      </Page>
    </>
  )
}

function Totals({ sessions }: { sessions: Parameters<typeof weekStreak>[0] }) {
  const streak = weekStreak(sessions, Date.now())
  const first = sessions.length ? Math.min(...sessions.map((s) => s.startedAt)) : null
  return (
    <Card className="hero p-5">
      <p className="text-sm font-medium text-muted">{first ? `Тренировки с ${fmtDate(first)}` : 'Пока ни одной тренировки'}</p>
      <div className="mt-2 grid grid-cols-2 gap-3">
        <div>
          <Rolling intro text={String(sessions.length)} className="text-4xl font-bold tracking-tight" />
          <p className="text-sm text-muted">{plural(sessions.length, 'тренировка', 'тренировки', 'тренировок')}</p>
        </div>
        <div>
          <Rolling intro text={tons(sessions.reduce((a, s) => a + sessionVolume(s), 0))} className="text-4xl font-bold tracking-tight" />
          <p className="text-sm text-muted">поднято всего</p>
        </div>
      </div>
      <p className="mt-4 flex items-center gap-2 text-sm font-medium">
        <FlameIcon size={20} className="shrink-0 text-accent" />
        {streak ? `${streak} ${plural(streak, 'неделя', 'недели', 'недель')} подряд с тренировками` : 'Потренируйся на этой неделе, и начнётся серия'}
      </p>
    </Card>
  )
}

function Row({ icon, title, text, path }: { icon: ReactNode; title: string; text: string; path: string }) {
  return (
    <Card onClick={() => go(path)} className="flex min-h-18 items-center gap-4">
      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-accent/12 text-accent">{icon}</div>
      <div className="min-w-0 flex-1">
        <p className="text-lg font-semibold">{title}</p>
        <p className="text-sm text-muted">{text}</p>
      </div>
      <NextIcon size={20} className="shrink-0 text-muted" />
    </Card>
  )
}
