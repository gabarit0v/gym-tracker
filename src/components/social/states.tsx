import { useEffect, useState, type ReactNode } from 'react'
import { Button, Card, Empty, Page, Skeleton } from '../ui'
import { CheckIcon, CloudIcon, LockIcon, OfflineIcon, UserIcon } from '../icons'
import { accessOf, checkAccess, currentUserId, rememberProfile, signOut, useCloud } from '../../cloud/cloud'
import { cloudEnabled } from '../../cloud/config'
import { toCloudError, type CloudError } from '../../cloud/errors'
import { getProfile, type Profile } from '../../cloud/social'
import { useRemote } from '../../cloud/remoteData'
import { go } from '../../router'
import { alertDialog } from '../dialog'

/** What to show instead of data that could not be loaded */
export function Problem({ error, onRetry }: { error: CloudError; onRetry: () => void }) {
  if (error.kind === 'setup') return <Empty icon={<CloudIcon size={30} />} title="Раздел ещё не настроен">Владельцу необходимо выполнить шаги из supabase/SETUP.md. Остальное приложение работает как обычно.</Empty>
  if (error.kind === 'login')
    return (
      <Empty icon={<UserIcon size={30} />} title="Требуется повторный вход">
        <p className="mb-4">Срок действия входа истёк.</p>
        <Button variant="primary" onClick={() => void signOut().then(() => go('/login'))}>Войти</Button>
      </Empty>
    )
  const offline = error.kind === 'offline'
  return (
    <Empty icon={offline ? <OfflineIcon size={30} /> : <CloudIcon size={30} />} title={offline ? 'Нет подключения к интернету' : 'Не удалось загрузить'}>
      <p className="mb-4">{offline ? 'Тренировки записываются и без интернета. Лента обновится, когда подключение восстановится.' : error.message}</p>
      <Button variant="primary" onClick={onRetry}>Повторить попытку</Button>
    </Empty>
  )
}

/** A thin strip above data that is on the screen but may be out of date */
export function StaleNote({ error }: { error: CloudError | null }) {
  if (!error) return null
  return <Card className="flex items-center gap-3 py-3! text-sm text-muted"><OfflineIcon size={20} className="shrink-0" />{error.kind === 'offline' ? 'Нет подключения. Показаны ранее загруженные данные' : error.message}</Card>
}

export interface Me {
  id: string
  profile: Profile
}

/** Who am I in the feed. `profile: null` = signed in, but the profile is not created yet. */
export function useMe() {
  const cloud = useCloud()
  const [id, setId] = useState(cloud.userId ?? null)
  const signedIn = cloudEnabled && accessOf(cloud) === 'in'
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

/** Signed in, but the owner has not opened the access: the rest of the app works as usual meanwhile */
export function Waiting({ children }: { children?: ReactNode }) {
  const cloud = useCloud()
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const waiting = accessOf(cloud) === 'waiting'
  const check = async () => {
    setBusy(true)
    setMsg(null)
    try {
      const a = await checkAccess()
      if (a === 'rejected') await alertDialog('Заявка отклонена', 'Аккаунт удалён. Тренировки на этом телефоне сохранены. Если это ошибка, свяжитесь с владельцем и подайте заявку повторно.')
      else if (a === 'in') await alertDialog('Доступ открыт', 'Вам доступны лента, профиль и общая библиотека упражнений.')
      else setMsg(a === 'waiting' ? 'Заявка ещё не рассмотрена. Проверьте позже.' : 'Доступ пока не предоставлен.')
    } catch (e) {
      const err = toCloudError(e)
      setMsg(err.kind === 'login' ? 'Срок действия входа истёк или заявка отклонена. Выйдите из аккаунта и войдите снова.' : `${err.message}. Повторите попытку.`)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Empty icon={waiting ? <CheckIcon size={30} /> : <LockIcon size={30} />} title={waiting ? 'Заявка отправлена' : 'Доступ закрыт'}>
      <p className="mb-4">{waiting ? 'Ожидайте одобрения владельца. Тренировки, программы и статистика доступны уже сейчас.' : 'Для этого аккаунта доступ не предоставлен. Обратитесь к владельцу. Тренировки на телефоне доступны как обычно.'}</p>
      <div className="space-y-2">
        <Button variant="primary" className="w-full" disabled={busy} onClick={check}>{busy ? 'Проверка…' : 'Проверить'}</Button>
        {children}
        <Button className="w-full" disabled={busy} onClick={() => void signOut()}>Выйти из аккаунта</Button>
      </div>
      <p role="status" className="mt-3 text-sm">{msg}</p>
      {cloud.email && <p className="mt-2 text-sm">{cloud.email}</p>}
    </Empty>
  )
}

/** Shows its content only to a signed in person with a profile, otherwise explains what is missing. */
export function SocialGate({ children }: { children: (me: Me) => ReactNode }) {
  const me = useMe()
  const access = accessOf(useCloud())
  if (!cloudEnabled) return <Page><Empty icon={<CloudIcon size={30} />} title="Облако выключено">Лента, профили и подписки работают через облако. Тренировки, программы и статистика работают и без него.</Empty></Page>
  if (access === 'waiting' || access === 'closed') return <Page><Waiting /></Page>
  if (!me.signedIn)
    return (
      <Page>
        <Empty icon={<UserIcon size={30} />} title="Войдите в аккаунт">
          <p className="mb-4">Здесь отображаются тренировки участников, на которых вы подписаны. Новые аккаунты одобряет владелец приложения.</p>
          <Button variant="primary" onClick={() => go('/login')}>Вход и регистрация</Button>
        </Empty>
      </Page>
    )
  if (me.id && me.profile) return <>{children({ id: me.id, profile: me.profile })}</>
  if (me.profile === null)
    return (
      <Page>
        <Empty icon={<UserIcon size={30} />} title="Создайте профиль">
          <p className="mb-4">Выберите имя пользователя, по которому вас смогут найти другие участники.</p>
          <Button variant="primary" onClick={() => go('/profile/edit')}>Создать профиль</Button>
        </Empty>
      </Page>
    )
  return <Page>{me.error ? <Problem error={me.error} onRetry={me.reload} /> : <Skeleton heights={[96, 260, 260]} />}</Page>
}
