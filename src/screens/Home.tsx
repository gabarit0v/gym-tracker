import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { useSettings } from '../db/settings'
import { startWorkout } from '../db/workout'
import { clearDemoData } from '../db/seed'
import { exportJSON } from '../db/backup'
import { nextInRotation } from '../lib/rotation'
import { sessionSetCount, sessionVolume } from '../lib/stats'
import { DAY, fmtDate, fmtDuration } from '../lib/dates'
import { Button, Card, Header, Page, Sheet, tons } from '../components/ui'
import { go } from '../router'

export function HomeScreen() {
  const settings = useSettings()
  const programs = useLiveQuery(() => db.programs.orderBy('order').toArray(), [], [])
  const sessions = useLiveQuery(() => db.sessions.orderBy('startedAt').reverse().toArray(), [], [])
  const [choose, setChoose] = useState(false)
  const active = sessions.find((s) => s.status === 'active')
  const done = sessions.filter((s) => s.status === 'done')
  const next = nextInRotation(programs, sessions)
  const hasDemo = programs.some((p) => p.isDemo) || sessions.some((s) => s.isDemo)
  const needBackup = done.length > 0 && (!settings.lastBackupAt || Date.now() - settings.lastBackupAt > 14 * DAY)

  const start = async (programId?: number, dayId?: string) => {
    await startWorkout(programId, dayId)
    go('/workout')
  }

  return (
    <>
      <Header title="Зал" />
      <Page>
        {active ? (
          <Card className="bg-accent/15 ring-1 ring-accent">
            <p className="text-sm text-muted">Тренировка идёт</p>
            <p className="mb-3 text-lg font-semibold">{active.dayName ?? 'Свободная тренировка'}</p>
            <Button variant="primary" className="w-full" onClick={() => go('/workout')}>Продолжить</Button>
          </Card>
        ) : (
          <Card>
            <p className="text-sm text-muted">Сегодня по очереди</p>
            {next ? (
              <>
                <p className="text-xl font-bold">{next.dayName}</p>
                <p className="mb-3 text-sm text-muted">{next.programName}</p>
                <Button variant="primary" className="w-full" onClick={() => start(next.programId, next.dayId)}>Начать тренировку</Button>
              </>
            ) : (
              <>
                <p className="mb-3">Программ в ротации нет. Создай программу или начни пустую тренировку.</p>
                <Button variant="primary" className="w-full" onClick={() => go('/programs')}>К программам</Button>
              </>
            )}
            <div className="mt-2 flex gap-2">
              <Button className="flex-1" onClick={() => setChoose(true)}>Другой день</Button>
              <Button className="flex-1" onClick={() => start()}>Пустая</Button>
            </div>
          </Card>
        )}

        {needBackup && (
          <Card className="ring-1 ring-yellow-500/50">
            <p className="mb-2 text-sm">
              {settings.lastBackupAt ? `Последний бэкап ${fmtDate(settings.lastBackupAt)}.` : 'Бэкапа ещё не было.'} Данные живут только на этом телефоне, сохрани копию.
            </p>
            <Button className="w-full" onClick={exportJSON}>Скачать бэкап</Button>
          </Card>
        )}

        {hasDemo && (
          <Card>
            <p className="mb-2 text-sm text-muted">Сейчас показаны демо-данные: программа и полтора месяца истории для примера.</p>
            <Button className="w-full" onClick={() => confirm('Удалить демо-программу и демо-историю?') && clearDemoData()}>Очистить демо-данные</Button>
          </Card>
        )}

        <h2 className="px-1 pt-2 text-lg font-bold">История</h2>
        {done.slice(0, 30).map((s) => (
          <Card key={s.id} onClick={() => go(`/history/${s.id}`)}>
            <div className="flex justify-between">
              <span className="font-semibold">{s.dayName ?? 'Тренировка'}</span>
              <span className="text-sm text-muted">{fmtDate(s.startedAt)}</span>
            </div>
            <p className="text-sm text-muted">
              {s.exercises.length} упр · {sessionSetCount(s)} подх · {tons(sessionVolume(s))}
              {s.finishedAt ? ` · ${fmtDuration(s.finishedAt - s.startedAt)}` : ''}
            </p>
          </Card>
        ))}
        {!done.length && <p className="px-1 text-muted">Пока пусто.</p>}
      </Page>

      <Sheet open={choose} onClose={() => setChoose(false)} title="Выбери день">
        {programs.map((p) => (
          <div key={p.id} className="space-y-2">
            <p className="text-sm text-muted">{p.name}</p>
            {p.days.map((d) => (
              <Button key={d.id} className="w-full text-left" onClick={() => start(p.id, d.id)}>
                {d.name} <span className="text-muted">· {d.exercises.length} упр</span>
              </Button>
            ))}
          </div>
        ))}
        {!programs.length && <p className="text-muted">Программ пока нет.</p>}
      </Sheet>
    </>
  )
}
