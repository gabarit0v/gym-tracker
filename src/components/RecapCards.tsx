import type { Session } from '../db/types'
import { useSettings } from '../db/settings'
import { freshRecap, isFinished, periodTitle, recapPeriods, type Period } from '../lib/recap'
import { periodTotals } from '../lib/stats'
import { plural } from '../lib/plural'
import { go } from '../router'
import { Button, Card, SectionTitle, tons } from './ui'
import { GiftIcon, NextIcon } from './icons'

const summary = (p: Period, sessions: Session[]) => {
  const t = periodTotals(sessions, p.from, p.to)
  return `${t.count} ${plural(t.count, 'тренировка', 'тренировки', 'тренировок')} · ${tons(t.volume)}`
}

/** Announcement on the home screen. Disappears once the report is opened. */
export function FreshRecap({ sessions }: { sessions: Session[] }) {
  const { recapSeen } = useSettings()
  const p = freshRecap(recapPeriods(sessions), recapSeen, Date.now())
  if (!p) return null
  return (
    <Card onClick={() => go(`/recap/${p.id}`)} className="flex items-center gap-4 ring-1 ring-accent/50">
      <div className="flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl bg-accent text-on-accent"><GiftIcon size={26} /></div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-accent">{p.kind === 'year' ? 'Итоги года готовы' : 'Новый отчёт за месяц'}</p>
        <p className="text-lg font-bold tracking-tight">{periodTitle(p)}</p>
        <p className="text-sm text-muted">{summary(p, sessions)}</p>
      </div>
      <NextIcon size={20} className="shrink-0 text-muted" />
    </Card>
  )
}

export function RecapRow({ period, sessions }: { period: Period; sessions: Session[] }) {
  return (
    <Card onClick={() => go(`/recap/${period.id}`)} className="flex min-h-16 items-center gap-3">
      <div className="min-w-0 flex-1">
        <p className={`font-semibold ${period.kind === 'year' ? 'text-lg' : ''}`}>{period.kind === 'year' ? `Итоги: ${periodTitle(period)}` : periodTitle(period)}</p>
        <p className="text-sm text-muted">{summary(period, sessions)}{isFinished(period, Date.now()) ? '' : ' · период не завершён'}</p>
      </div>
      <NextIcon size={20} className="shrink-0 text-muted" />
    </Card>
  )
}

/** Section on the home screen: the running month and year, the rest is one tap away */
export function RecapSection({ sessions }: { sessions: Session[] }) {
  const periods = recapPeriods(sessions)
  if (!periods.length) return null
  const top = [periods.find((p) => p.kind === 'month')!, periods.find((p) => p.kind === 'year')!]
  return (
    <>
      <div className="flex items-end justify-between">
        <SectionTitle>Отчёты</SectionTitle>
        {periods.length > 2 && <Button variant="ghost" className="-mb-2 px-2" onClick={() => go('/recap')}>Все</Button>}
      </div>
      {top.map((p) => <RecapRow key={p.id} period={p} sessions={sessions} />)}
    </>
  )
}
