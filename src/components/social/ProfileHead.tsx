import type { ReactNode } from 'react'
import type { Profile, ProfileStats } from '../../cloud/social'
import { POST_RETENTION_DAYS } from '../../cloud/social'
import { plural } from '../../lib/plural'
import { go } from '../../router'
import { Card, Rolling, tons } from '../ui'
import { LockIcon } from '../icons'
import { Avatar, personName } from './Avatar'

export function ProfileHead({ profile, stats, total, children }: { profile: Profile; stats?: ProfileStats; /** workouts of all time, if the person shows the history */ total?: number; children: ReactNode }) {
  return (
    <Card className="hero p-5">
      <div className="flex items-center gap-4">
        <Avatar person={profile} size={76} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-2xl leading-tight font-bold tracking-tight">{personName(profile)}</p>
          <p className="flex items-center gap-1 text-muted"><span className="truncate">@{profile.username}</span>{profile.is_private && <LockIcon size={16} className="shrink-0" aria-label="закрытый профиль" />}</p>
        </div>
      </div>
      {profile.bio && <p className="mt-3 break-words whitespace-pre-wrap">{profile.bio}</p>}
      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
        {total === undefined ? <Count n={stats?.workouts} label={plural(stats?.workouts ?? 0, 'пост', 'поста', 'постов')} /> : <Count n={total} label={plural(total, 'тренировка', 'тренировки', 'тренировок')} />}
        <Count n={stats?.followers} label={plural(stats?.followers ?? 0, 'подписчик', 'подписчика', 'подписчиков')} onClick={() => go(`/u/${profile.user_id}/followers`)} />
        <Count n={stats?.following} label={plural(stats?.following ?? 0, 'подписка', 'подписки', 'подписок')} onClick={() => go(`/u/${profile.user_id}/following`)} />
      </div>
      {total === undefined && !!Number(stats?.volume) && <p className="mt-2 text-center text-sm text-muted">{tons(Number(stats?.volume))} в постах за {POST_RETENTION_DAYS} дней</p>}
      <div className="mt-4 flex gap-2">{children}</div>
    </Card>
  )
}

function Count({ n, label, onClick }: { n?: number | null; label: string; onClick?: () => void }) {
  const inner = (
    <>
      <span className="block text-2xl font-bold tracking-tight">{n == null ? '—' : <Rolling intro text={String(n)} />}</span>
      <span className="block text-xs text-muted">{label}</span>
    </>
  )
  return onClick ? <button className="min-h-14 rounded-2xl bg-fg/6 py-1.5" onClick={onClick}>{inner}</button> : <div className="min-h-14 rounded-2xl py-1.5">{inner}</div>
}
