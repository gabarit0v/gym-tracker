import { useState } from 'react'
import { db } from '../db/db'
import { forget, useRemote } from '../cloud/remoteData'
import { toCloudError } from '../cloud/errors'
import { deletePost, getPost, type Post } from '../cloud/social'
import { Card, Button, Empty, Header, Page, Sheet, Skeleton, kg } from '../components/ui'
import { alertDialog, confirmDialog } from '../components/dialog'
import { FeedIcon, TrophyIcon } from '../components/icons'
import { Comments } from '../components/social/Comments'
import { MentionText } from '../components/social/Mentions'
import { MentionedNote, PostActions, PostAuthor, PostNumbers, PostPhotos } from '../components/social/PostCard'
import { RemoteImage } from '../components/social/RemoteImage'
import { Problem, SocialGate, StaleNote, type Me } from '../components/social/states'
import { MUSCLE_LABELS } from '../db/types'
import { setText } from '../lib/postSummary'
import { fmtDate } from '../lib/dates'
import { back } from '../router'

const PR_LABEL = { weight: 'вес', e1rm: '1ПМ', reps: 'повторы' }

export function PostScreen({ id }: { id: string }) {
  return (
    <>
      <Header title="Тренировка" backBtn />
      <SocialGate>{(me) => <Body id={id} me={me} />}</SocialGate>
    </>
  )
}

function Body({ id, me }: { id: string; me: Me }) {
  const { data: post, error, reload } = useRemote(`posts:one:${id}`, () => getPost(id))
  const [photo, setPhoto] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)

  const remove = async (p: Post) => {
    if (!(await confirmDialog('Удалить публикацию?', { text: 'Публикация будет удалена вместе с фото, отметками и комментариями. Тренировка останется в вашей истории.', ok: 'Удалить', danger: true }))) return
    setBusy(true)
    try {
      await deletePost(p)
      await db.sessions.filter((s) => s.postId === p.id).modify({ postId: undefined, postedAt: undefined })
      forget('posts:')
      forget('person:')
      back()
    } catch (e) {
      setBusy(false)
      await alertDialog('Не удалось удалить', toCloudError(e).message)
    }
  }

  if (post === undefined) return <Page>{error ? <Problem error={error} onRetry={reload} /> : <Skeleton heights={[240, 140, 140]} />}</Page>
  if (!post) return <Page><Empty icon={<FeedIcon size={30} />} title="Публикация недоступна">Она удалена, срок хранения (30 дней) истёк или профиль закрыт.</Empty></Page>
  const s = post.summary
  return (
    <Page>
      <StaleNote error={error} />
      <Card className="space-y-3">
        <PostAuthor post={post} />
        <MentionedNote post={post} />
        <div>
          <h2 className="text-2xl leading-snug font-bold tracking-tight break-words">{post.title}</h2>
          <p className="text-sm text-muted">{fmtDate(Date.parse(post.started_at))}</p>
        </div>
        {post.notes && <p className="break-words whitespace-pre-wrap"><MentionText text={post.notes} /></p>}
        <PostNumbers post={post} />
        <PostPhotos post={post} onOpen={setPhoto} />
        <PostActions post={post} me={me.id} onComments={() => document.getElementById('comments')?.scrollIntoView({ behavior: 'smooth' })} />
      </Card>

      {s.records.length > 0 && (
        <Card className="hero">
          <p className="mb-2 flex items-center gap-2 text-lg font-bold tracking-tight"><TrophyIcon className="text-accent" />Рекорды: {s.records.length}</p>
          {s.records.map((p, i) => (
            <p key={i} className="py-0.5 text-sm">{p.name}: {PR_LABEL[p.kind]} {p.kind === 'reps' ? `${kg(p.weight)}×${p.reps}` : kg(p.value)} (было {kg(p.previous)})</p>
          ))}
        </Card>
      )}

      {s.exercises.map((e, i) => (
        <Card key={i}>
          <p className="text-lg leading-snug font-bold tracking-tight">{e.name}</p>
          <p className="mb-1 text-sm text-muted">{MUSCLE_LABELS[e.muscle]}{e.superset ? ` · суперсет ${e.superset}` : ''}</p>
          {e.sets.map((x, k) => (
            <p key={k} className="flex gap-3 py-0.5 tabular-nums">
              <span className={`w-6 shrink-0 font-semibold ${x.type === 'warmup' ? 'text-warn' : x.type === 'drop' ? 'text-drop' : 'text-muted'}`}>
                {x.type === 'warmup' ? 'Р' : x.type === 'drop' ? 'Д' : e.sets.slice(0, k + 1).filter((y) => y.type === 'normal').length}
              </span>
              <span>{setText(x)}{x.rpe ? <span className="text-muted"> @{x.rpe}</span> : null}</span>
            </p>
          ))}
        </Card>
      ))}

      <Comments post={post} me={me.id} onChange={reload} />

      {post.user_id === me.id && <Button variant="danger" className="w-full" disabled={busy} onClick={() => remove(post)}>{busy ? 'Удаление…' : 'Удалить публикацию'}</Button>}

      <Sheet open={photo !== null} onClose={() => setPhoto(null)} title={`Фото ${(photo ?? 0) + 1} из ${post.photo_paths.length}`}>
        {photo !== null && <RemoteImage bucket="posts" path={post.photo_paths[photo]} alt="Фото с тренировки" fit="contain" className="h-[65vh] rounded-2xl" />}
        {post.photo_paths.length > 1 && <Button className="w-full" onClick={() => setPhoto(((photo ?? 0) + 1) % post.photo_paths.length)}>Следующее</Button>}
      </Sheet>
    </Page>
  )
}
