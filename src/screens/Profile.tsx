import type { ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { getStats } from '../cloud/social'
import { useRemote } from '../cloud/remoteData'
import { accessOf, useCloud } from '../cloud/cloud'
import { useWaiting } from '../cloud/admin'
import { ShareTrainingCard } from '../components/social/ShareTraining'
import { cloudEnabled } from '../cloud/config'
import { ProfileHead } from '../components/social/ProfileHead'
import { useMe, Waiting } from '../components/social/states'
import { Button, Card, CountBadge, Header, Page, Rolling, Skeleton, tons } from '../components/ui'
import { ChartIcon, FlameIcon, NextIcon, SlidersIcon, SparkIcon, UserIcon } from '../components/icons'
import { sessionVolume } from '../lib/stats'
import { weekStreak } from '../lib/recap'
import { plural } from '../lib/plural'
import { fmtDate } from '../lib/dates'
import { go } from '../router'

export function ProfileScreen() {
  const sessions = useLiveQuery(() => db.sessions.where('status').equals('done').toArray(), [])
  const cloud = useCloud()
  const requests = useWaiting()
  return (
    <>
      <Header title="Профиль" />
      <Page>
        <SocialHead />
        {cloud.profile && <ShareTrainingCard profile={cloud.profile} />}
        {sessions ? <Totals sessions={sessions} /> : <Skeleton heights={[176]} />}
        <Row icon={<ChartIcon />} title="Статистика" text="Графики, рекорды, замеры тела" path="/stats" />
        <Row icon={<SparkIcon />} title="ИИ-тренер" text="Вопросы о тренировках и программе" path="/ai" />
        <Row icon={<SlidersIcon />} title="Настройки" text="Оформление, таймер, резервные копии, аккаунт" path="/settings" badge={requests} />
      </Page>
    </>
  )
}

/** The part other people see. Without the cloud there is only a short invitation, or nothing at all. */
function SocialHead() {
  const me = useMe()
  const access = accessOf(useCloud())
  const stats = useRemote(me.id && me.profile ? `stats:${me.id}` : null, () => getStats(me.id!))
  if (!cloudEnabled) return null
  if (access === 'waiting' || access === 'closed') return <Card><Waiting /></Card>
  if (me.profile && me.id)
    return (
      <ProfileHead profile={me.profile} stats={stats.data}>
        <Button className="flex-1" onClick={() => go(`/u/${me.id}`)}>Мой профиль</Button>
        <Button className="flex-1" onClick={() => go('/profile/edit')}>Изменить</Button>
      </ProfileHead>
    )
  if (me.signedIn && me.profile === undefined) return me.error ? null : <Skeleton heights={[230]} />
  return <Row icon={<UserIcon />} title={me.signedIn ? 'Создать профиль' : 'Вход и регистрация'} text="Лента участников и публикация тренировок" path={me.signedIn ? '/profile/edit' : '/login'} />
}

function Totals({ sessions }: { sessions: Parameters<typeof weekStreak>[0] }) {
  const streak = weekStreak(sessions, Date.now())
  const first = sessions.length ? Math.min(...sessions.map((s) => s.startedAt)) : null
  return (
    <Card className="hero p-5">
      <p className="text-sm font-medium text-muted">{first ? `Тренировки с ${fmtDate(first)}` : 'Тренировок пока нет'}</p>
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
        {streak ? `${streak} ${plural(streak, 'неделя', 'недели', 'недель')} подряд с тренировками` : 'Проведите тренировку на этой неделе, чтобы начать серию'}
      </p>
    </Card>
  )
}

function Row({ icon, title, text, path, badge = 0 }: { icon: ReactNode; title: string; text: string; path: string; badge?: number }) {
  return (
    <Card onClick={() => go(path)} className="flex min-h-18 items-center gap-4">
      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-accent/12 text-accent">{icon}</div>
      <div className="min-w-0 flex-1">
        <p className="text-lg font-semibold">{title}</p>
        <p className="text-sm text-muted">{text}</p>
      </div>
      <CountBadge n={badge} label="заявок" />
      <NextIcon size={20} className="shrink-0 text-muted" />
    </Card>
  )
}
