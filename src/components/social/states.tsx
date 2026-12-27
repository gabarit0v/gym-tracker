import { useEffect, useState, type ReactNode } from 'react'
import { Button, Card, Empty, Page, Skeleton } from '../ui'
import { CloudIcon, OfflineIcon, UserIcon } from '../icons'
import { currentUserId, rememberProfile, useCloud } from '../../cloud/cloud'
import { cloudEnabled } from '../../cloud/config'
import type { CloudError } from '../../cloud/errors'
import { getProfile, type Profile } from '../../cloud/social'
import { useRemote } from '../../cloud/remoteData'
import { go } from '../../router'

/** What to show instead of data that could not be loaded */
export function Problem({ error, onRetry }: { error: CloudError; onRetry: () => void }) {
  if (error.kind === 'setup') return <Empty icon={<CloudIcon size={30} />} title="Раздел ещё не настроен">Владельцу нужно один раз выполнить шаги из supabase/SETUP.md. Остальное приложение работает как обычно.</Empty>
  if (error.kind === 'login')
    return (
      <Empty icon={<UserIcon size={30} />} title="Нужно войти заново">
        <p className="mb-4">Вход в облако устарел.</p>
        <Button variant="primary" onClick={() => go('/settings')}>В настройки</Button>
      </Empty>
    )
  const offline = error.kind === 'offline'
  return (
    <Empty icon={offline ? <OfflineIcon size={30} /> : <CloudIcon size={30} />} title={offline ? 'Нет сети' : 'Не получилось загрузить'}>
      <p className="mb-4">{offline ? 'Тренировки записываются и без неё, а лента подождёт.' : error.message}</p>
      <Button variant="primary" onClick={onRetry}>Попробовать ещё раз</Button>
    </Empty>
  )
}

/** A thin strip above data that is on the screen but may be out of date */
export function StaleNote({ error }: { error: CloudError | null }) {
  if (!error) return null
  return <Card className="flex items-center gap-3 py-3! text-sm text-muted"><OfflineIcon size={20} className="shrink-0" />{error.kind === 'offline' ? 'Нет сети, показываю то, что загружено раньше' : error.message}</Card>
}

export interface Me {
  id: string
  profile: Profile
}

/** Who am I in the feed. `profile: null` = signed in, but the profile is not created yet. */
export function useMe() {
  const cloud = useCloud()
  const [id, setId] = useState(cloud.userId ?? null)
  const signedIn = cloudEnabled && !!cloud.email
  useEffect(() => {
    if (!signedIn) setId(null)
    else void currentUserId().then(setId)
  }, [signedIn, cloud.userId])
  const remote = useRemote(signedIn && id ? `me:${id}` : null, async () => {
    const p = await getProfile(id!)
    if (JSON.stringify(p ?? undefined) !== JSON.stringify(cloud.profile)) rememberProfile(p)
    return p
  })
  // the copy saved on the phone is enough to open the screens
  const profile = remote.data !== undefined ? remote.data : (cloud.profile ?? undefined)
  return { signedIn, id, profile, error: remote.error, reload: remote.reload }
}

/** Shows its content only to a signed in person with a profile, otherwise explains what is missing. */
export function SocialGate({ children }: { children: (me: Me) => ReactNode }) {
  const me = useMe()
  if (!cloudEnabled) return <Page><Empty icon={<CloudIcon size={30} />} title="Облако выключено">Лента, профили и подписки работают через облако. Тренировки, программы и статистика работают и без него.</Empty></Page>
  if (!me.signedIn)
    return (
      <Page>
        <Empty icon={<UserIcon size={30} />} title="Войди, чтобы видеть друзей">
          <p className="mb-4">Здесь тренировки тех, на кого ты подписан. Логин и пароль выдаёт владелец приложения.</p>
          <Button variant="primary" onClick={() => go('/settings')}>Войти в настройках</Button>
        </Empty>
      </Page>
    )
  if (me.id && me.profile) return <>{children({ id: me.id, profile: me.profile })}</>
  if (me.profile === null)
    return (
      <Page>
        <Empty icon={<UserIcon size={30} />} title="Создай профиль">
          <p className="mb-4">Придумай ник, по нему тебя найдут друзья.</p>
          <Button variant="primary" onClick={() => go('/profile/edit')}>Создать профиль</Button>
        </Empty>
      </Page>
    )
  return <Page>{me.error ? <Problem error={me.error} onRetry={me.reload} /> : <Skeleton heights={[96, 260, 260]} />}</Page>
}
