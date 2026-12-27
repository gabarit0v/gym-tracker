import { Button, Empty, Header, IconButton, Page } from '../components/ui'
import { AddUserIcon, FeedIcon, SearchIcon } from '../components/icons'
import { PostList, usePosts } from '../components/social/PostList'
import { PullToRefresh } from '../components/social/PullToRefresh'
import { QueueNote } from '../components/social/QueueNote'
import { SocialGate, type Me } from '../components/social/states'
import { getFeed, getRequests } from '../cloud/social'
import { sendOutbox } from '../cloud/publish'
import { useRemote } from '../cloud/remoteData'
import { useCloud } from '../cloud/cloud'
import { go } from '../router'

export function FeedScreen() {
  const cloud = useCloud()
  return (
    <>
      <Header title="Лента" right={cloud.profile && <Buttons id={cloud.profile.user_id} />} />
      <SocialGate>{(me) => <Feed me={me} />}</SocialGate>
    </>
  )
}

function Buttons({ id }: { id: string }) {
  const requests = useRemote(`requests:${id}`, () => getRequests(id)).data?.length ?? 0
  return (
    <>
      {requests > 0 && (
        <IconButton label={`Запросы на подписку: ${requests}`} className="relative text-accent" onClick={() => go('/requests')}>
          <AddUserIcon />
          <span className="absolute top-0.5 right-0 flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1 text-xs font-bold text-on-accent">{requests}</span>
        </IconButton>
      )}
      <IconButton label="Найти участников" className="text-accent" onClick={() => go('/people')}><SearchIcon /></IconButton>
    </>
  )
}

function Feed({ me }: { me: Me }) {
  const list = usePosts('feed', getFeed)
  return (
    <PullToRefresh onRefresh={async () => { await sendOutbox(); await list.refresh() }}>
      <Page>
        <QueueNote userId={me.id} />
        <PostList
          list={list}
          me={me.id}
          empty={
            <Empty icon={<FeedIcon size={30} />} title="В ленте пока нет публикаций">
              <p className="mb-4">Подпишитесь на других участников, чтобы видеть их тренировки. Ваши публикации также появятся здесь.</p>
              <Button variant="primary" onClick={() => go('/people')}>Найти участников</Button>
            </Empty>
          }
        />
      </Page>
    </PullToRefresh>
  )
}
