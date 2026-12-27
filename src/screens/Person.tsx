import { useRemote } from '../cloud/remoteData'
import { followStatus, getProfile, getStats, getUserPosts } from '../cloud/social'
import { useCloud } from '../cloud/cloud'
import { Button, Empty, Header, Page, Skeleton } from '../components/ui'
import { DumbbellIcon, LockIcon, UserIcon } from '../components/icons'
import { FollowButton } from '../components/social/FollowButton'
import { PostList, usePosts } from '../components/social/PostList'
import { ProfileHead } from '../components/social/ProfileHead'
import { PullToRefresh } from '../components/social/PullToRefresh'
import { Problem, SocialGate, StaleNote, type Me } from '../components/social/states'
import { go } from '../router'

const loadPerson = async (me: string, id: string) => {
  const [profile, stats, status] = await Promise.all([getProfile(id), getStats(id), me === id ? ('none' as const) : followStatus(me, id)])
  return profile && { profile, stats, status }
}

export function PersonScreen({ id }: { id: string }) {
  const { profile } = useCloud()
  return (
    <>
      <Header title={profile?.user_id === id ? 'Мои посты' : 'Профиль'} backBtn />
      <SocialGate>{(me) => <Person key={id} id={id} me={me} />}</SocialGate>
    </>
  )
}

function Person({ id, me }: { id: string; me: Me }) {
  const { data, error, reload } = useRemote(`person:${id}`, () => loadPerson(me.id, id))
  const mine = id === me.id
  if (data === undefined) return <Page>{error ? <Problem error={error} onRetry={reload} /> : <Skeleton heights={[250, 260]} />}</Page>
  if (!data) return <Page><Empty icon={<UserIcon size={30} />} title="Такого профиля нет" /></Page>
  const hidden = !mine && data.profile.is_private && data.status !== 'accepted'
  const head = (
    <>
      <StaleNote error={error} />
      <ProfileHead profile={data.profile} stats={data.stats}>
        {mine ? <Button className="flex-1" onClick={() => go('/profile/edit')}>Редактировать</Button> : <FollowButton me={me.id} id={id} isPrivate={data.profile.is_private} status={data.status} onChange={reload} />}
      </ProfileHead>
    </>
  )
  if (hidden)
    return (
      <PullToRefresh onRefresh={reload}>
        <Page>
          {head}
          <Empty icon={<LockIcon size={30} />} title="Закрытый профиль">{data.status === 'pending' ? 'Тренировки появятся, когда запрос примут.' : 'Подпишись, чтобы видеть тренировки.'}</Empty>
        </Page>
      </PullToRefresh>
    )
  return <Posts id={id} me={me} head={head} reload={reload} />
}

function Posts({ id, me, head, reload }: { id: string; me: Me; head: React.ReactNode; reload: () => Promise<void> }) {
  const list = usePosts(id, (before) => getUserPosts(id, before))
  return (
    <PullToRefresh onRefresh={async () => void (await Promise.all([reload(), list.refresh()]))}>
      <Page>
        {head}
        <PostList
          list={list}
          me={me.id}
          empty={<Empty icon={<DumbbellIcon size={30} />} title="Постов пока нет">{id === me.id ? 'Закончи тренировку и нажми «Опубликовать».' : 'За последние 30 дней ничего не опубликовано.'}</Empty>}
        />
      </Page>
    </PullToRefresh>
  )
}
