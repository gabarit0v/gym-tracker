import { useEffect, useState, type ReactNode } from 'react'
import { toCloudError } from '../cloud/errors'
import { forget, useRemote } from '../cloud/remoteData'
import { acceptFollower, getFollowers, getFollowing, getRequests, removeFollower, searchPeople, type Person } from '../cloud/social'
import { Button, Card, Empty, Header, IconButton, Page, Skeleton } from '../components/ui'
import { alertDialog, confirmDialog } from '../components/dialog'
import { AddUserIcon, CloseIcon, NextIcon, SearchIcon, UserIcon } from '../components/icons'
import { Avatar, personName } from '../components/social/Avatar'
import { Problem, SocialGate, StaleNote, type Me } from '../components/social/states'
import { go } from '../router'

function PersonRow({ person, children }: { person: Person; children?: ReactNode }) {
  return (
    <Card className="flex items-center gap-2 py-3!">
      <button className="tap-soft flex min-h-12 min-w-0 flex-1 items-center gap-3 text-left" onClick={() => go(`/u/${person.user_id}`)}>
        <Avatar person={person} size={48} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{personName(person)}</span>
          <span className="block truncate text-sm text-muted">@{person.username}</span>
        </span>
      </button>
      {children ?? <NextIcon size={20} className="shrink-0 text-muted" />}
    </Card>
  )
}

/** Search by nickname */
export function PeopleScreen() {
  return (
    <>
      <Header title="Поиск участников" backBtn />
      <SocialGate>{(me) => <Search me={me} />}</SocialGate>
    </>
  )
}
function Search({ me }: { me: Me }) {
  const [text, setText] = useState('')
  const [asked, setAsked] = useState('')
  // the server is asked when the typing pauses
  useEffect(() => {
    const t = setTimeout(() => setAsked(text.trim()), 300)
    return () => clearTimeout(t)
  }, [text])
  const { data, error, reload } = useRemote(`people:search:${asked}`, () => searchPeople(asked))
  const list = data?.filter((p) => p.user_id !== me.id)
  return (
    <Page>
      <div className="relative">
        <SearchIcon size={20} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted" />
        <input className="h-13 w-full rounded-2xl bg-card pr-4 pl-12 shadow-soft outline-none focus:ring-2 focus:ring-accent" value={text} placeholder="Имя пользователя" aria-label="Имя пользователя" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="search" onChange={(e) => setText(e.target.value)} />
      </div>
      {data && <StaleNote error={error} />}
      {!data && (error ? <Problem error={error} onRetry={reload} /> : <Skeleton heights={[72, 72, 72]} />)}
      {list?.map((p) => <PersonRow key={p.user_id} person={p} />)}
      {list && !list.length && <Empty icon={<UserIcon size={30} />} title="Никто не найден">{asked ? 'Проверьте имя пользователя: оно пишется латиницей.' : 'Другие участники ещё не создали профили.'}</Empty>}
    </Page>
  )
}

/** Who wants to follow my private profile */
export function RequestsScreen() {
  return (
    <>
      <Header title="Запросы на подписку" backBtn />
      <SocialGate>{(me) => <Requests me={me} />}</SocialGate>
    </>
  )
}
function Requests({ me }: { me: Me }) {
  const { data, error, reload, set } = useRemote(`requests:${me.id}`, () => getRequests(me.id))
  const answer = async (p: Person, yes: boolean) => {
    set(data!.filter((x) => x !== p))
    try {
      await (yes ? acceptFollower(me.id, p.user_id) : removeFollower(me.id, p.user_id))
      forget('people:')
    } catch (e) {
      await alertDialog('Не удалось выполнить', toCloudError(e).message)
    }
    await reload()
  }
  return (
    <Page>
      {data && <StaleNote error={error} />}
      {!data && (error ? <Problem error={error} onRetry={reload} /> : <Skeleton heights={[120, 120]} />)}
      {data?.map((p) => (
        <Card key={p.user_id} className="space-y-3">
          <button className="tap-soft flex w-full items-center gap-3 text-left" onClick={() => go(`/u/${p.user_id}`)}>
            <Avatar person={p} size={48} />
            <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{personName(p)}</span><span className="block truncate text-sm text-muted">@{p.username}</span></span>
          </button>
          <div className="flex gap-2">
            <Button variant="primary" className="flex-1" onClick={() => answer(p, true)}>Принять</Button>
            <Button className="flex-1" onClick={() => answer(p, false)}>Отклонить</Button>
          </div>
        </Card>
      ))}
      {data && !data.length && <Empty icon={<AddUserIcon size={30} />} title="Запросов нет">Запросы поступают, если ваш профиль закрыт.</Empty>}
    </Page>
  )
}

export function FollowListScreen({ id, kind }: { id: string; kind: 'followers' | 'following' }) {
  return (
    <>
      <Header title={kind === 'followers' ? 'Подписчики' : 'Подписки'} backBtn />
      <SocialGate>{(me) => <FollowList id={id} kind={kind} me={me} />}</SocialGate>
    </>
  )
}
function FollowList({ id, kind, me }: { id: string; kind: 'followers' | 'following'; me: Me }) {
  const { data, error, reload } = useRemote(`people:${kind}:${id}`, () => (kind === 'followers' ? getFollowers(id) : getFollowing(id)))
  const drop = async (p: Person) => {
    if (!(await confirmDialog(`Убрать @${p.username} из подписчиков?`, { text: me.profile.is_private ? 'Ваши тренировки станут недоступны этому участнику. Уведомление не отправляется.' : 'Ваш профиль открыт, поэтому тренировки останутся видны всем участникам.', ok: 'Убрать', danger: true }))) return
    try {
      await removeFollower(me.id, p.user_id)
      forget('person:')
    } catch (e) {
      await alertDialog('Не удалось выполнить', toCloudError(e).message)
    }
    await reload()
  }
  return (
    <Page>
      {data && <StaleNote error={error} />}
      {!data && (error ? <Problem error={error} onRetry={reload} /> : <Skeleton heights={[72, 72, 72]} />)}
      {data?.map((p) => (
        <PersonRow key={p.user_id} person={p}>
          {kind === 'followers' && id === me.id ? <IconButton label="Убрать из подписчиков" className="text-muted" onClick={() => drop(p)}><CloseIcon size={20} /></IconButton> : undefined}
        </PersonRow>
      ))}
      {data && !data.length && <Empty icon={<UserIcon size={30} />} title="Список пуст">{id === me.id ? undefined : 'Закрытые профили в этом списке не показываются.'}</Empty>}
    </Page>
  )
}
