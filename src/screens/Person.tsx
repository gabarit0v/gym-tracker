import type { ReactNode } from 'react'
import { useRemote } from '../cloud/remoteData'
import { followStatus, getOverview, getProfile, getStats, getUserPosts, type Profile } from '../cloud/social'
import type { CloudError } from '../cloud/errors'
import { useCloud } from '../cloud/cloud'
import { Button, Empty, Header, Page, SectionTitle, Skeleton } from '../components/ui'
import { DumbbellIcon, LockIcon, UserIcon } from '../components/icons'
import { FollowButton } from '../components/social/FollowButton'
import { PostList, usePosts } from '../components/social/PostList'
import { personName } from '../components/social/Avatar'
import { LinkCard, PhotoStrip, Programs, WeeksCard } from '../components/social/ProfileParts'
import { ShareTrainingCard } from '../components/social/ShareTraining'
import { ProfileHead } from '../components/social/ProfileHead'
import { PullToRefresh } from '../components/social/PullToRefresh'
import { Problem, SocialGate, StaleNote, type Me } from '../components/social/states'
import { fmtDate } from '../lib/dates'
import { go } from '../router'

const loadPerson = async (me: string, id: string) => {
  const [profile, stats, status] = await Promise.all([getProfile(id), getStats(id), me === id ? ('none' as const) : followStatus(me, id)])
  return profile && { profile, stats, status }
}

export function PersonScreen({ id }: { id: string }) {
  const { profile } = useCloud()
  return (
    <>
      <Header title={profile?.user_id === id ? 'Мой профиль' : 'Профиль'} backBtn />
      <SocialGate>{(me) => <Person key={id} id={id} me={me} />}</SocialGate>
    </>
  )
}

function Person({ id, me }: { id: string; me: Me }) {
  const { data, error, reload } = useRemote(`person:${id}`, () => loadPerson(me.id, id))
  const mine = id === me.id
  if (data === undefined) return <Page>{error ? <Problem error={error} onRetry={reload} /> : <Skeleton heights={[250, 260]} />}</Page>
  if (!data) return <Page><Empty icon={<UserIcon size={30} />} title="Профиль не найден" /></Page>
  const hidden = !mine && data.profile.is_private && data.status !== 'accepted'
  const head = (total?: number) => (
    <ProfileHead profile={data.profile} stats={data.stats} total={total}>
      {mine ? <Button className="flex-1" onClick={() => go('/profile/edit')}>Редактировать</Button> : <FollowButton me={me.id} id={id} isPrivate={data.profile.is_private} status={data.status} onChange={reload} />}
    </ProfileHead>
  )
  if (hidden)
    return (
      <PullToRefresh onRefresh={reload}>
        <Page>
          <StaleNote error={error} />
          {head()}
          <Empty icon={<LockIcon size={30} />} title="Закрытый профиль">{data.status === 'pending' ? 'Тренировки станут доступны после одобрения запроса.' : 'Подпишитесь, чтобы видеть тренировки.'}</Empty>
        </Page>
      </PullToRefresh>
    )
  return <Open profile={data.profile} me={me} head={head} error={error} reload={reload} />
}

/** Everything a visitor may see: photos, weeks, comparison, programs, posts */
function Open({ profile, me, head, error, reload }: { profile: Profile; me: Me; head: (total?: number) => ReactNode; error: CloudError | null; reload: () => Promise<void> }) {
  const id = profile.user_id
  const mine = id === me.id
  const list = usePosts(id, (before) => getUserPosts(id, before))
  const training = useRemote(`training:${id}`, () => getOverview(id))
  const t = training.data
  return (
    <PullToRefresh onRefresh={async () => void (await Promise.all([reload(), list.refresh(), training.reload()]))}>
      <Page>
        <PhotoStrip posts={list.pages?.posts ?? []} />
        <StaleNote error={error} />
        {head(t?.workouts)}
        {mine && <ShareTrainingCard profile={profile} />}
        {t && (
          <>
            <WeeksCard overview={t} />
            {!mine && <LinkCard title="Сравнить" text="Ваши результаты рядом, по упражнениям" people={[me.profile, profile]} onClick={() => go(`/u/${id}/compare`)} />}
            <LinkCard title="Прошлые тренировки" text={t.since ? `Всего ${t.workouts}, с ${fmtDate(t.since)}` : undefined} onClick={() => go(`/u/${id}/history`)} />
            <Programs programs={t.programs} />
          </>
        )}
        {t === null && !mine && <p className="px-1 text-sm text-muted">График, программы и сравнение появятся, когда {personName(profile)} откроет историю в своём профиле.</p>}
        <SectionTitle>Публикации</SectionTitle>
        <PostList
          list={list}
          me={me.id}
          empty={<Empty icon={<DumbbellIcon size={30} />} title="Публикаций пока нет">{mine ? 'Завершите тренировку и нажмите «Опубликовать».' : 'За последние 30 дней ничего не опубликовано.'}</Empty>}
        />
      </Page>
    </PullToRefresh>
  )
}
