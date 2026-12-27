import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/db'
import type { Session, Visibility } from '../../db/types'
import { isPublished, publishSession } from '../../cloud/publish'
import { DAY } from '../../lib/dates'
import type { Photo } from '../../lib/photo'
import { go } from '../../router'
import { alertDialog } from '../dialog'
import { EyeOffIcon, FeedIcon, NextIcon } from '../icons'
import { Button, Card, Field, Sheet, areaCls, inputCls } from '../ui'
import { MentionArea } from './Mentions'
import { PhotoPicker } from './PhotoPicker'
import { POST_VISIBILITY, VisibilityPicker } from './VisibilityPicker'
import { QueuedPost } from './QueueNote'
import { useMe } from './states'

/** Offer to share a finished workout, or where its post is now. Nothing for those who do not use the cloud. */
export function PublishCard({ session }: { session: Session }) {
  const { signedIn, profile } = useMe()
  const [open, setOpen] = useState(false)
  const queued = useLiveQuery(() => db.outbox.filter((p) => p.sessionId === session.id && p.startedAt === session.startedAt).first(), [session.id, session.startedAt])
  if (!signedIn || session.status !== 'done' || !session.exercises.length) return null
  if (queued) return <QueuedPost post={queued} />
  if (isPublished(session))
    return (
      <Card onClick={() => go(`/post/${session.postId}`)} className="flex min-h-14 items-center gap-3 py-3!">
        <FeedIcon className="shrink-0 text-accent" />
        <span className="flex-1 font-medium">Опубликована в ленте</span>
        <NextIcon size={20} className="shrink-0 text-muted" />
      </Card>
    )
  // not known yet: still loading, or the feed is not set up on the server
  if (profile === undefined) return null
  const start = () => (profile ? setOpen(true) : go('/profile/edit'))
  const onlyMe = session.visibility === 'me' // chosen on purpose, so no big offer
  const fresh = !onlyMe && Date.now() - (session.finishedAt ?? session.startedAt) < 2 * DAY
  return (
    <>
      {fresh ? (
        <Card className="hero space-y-3">
          <div>
            <p className="text-lg font-bold tracking-tight">Опубликовать тренировку?</p>
            <p className="text-sm text-muted">{profile ? 'Вы можете добавить фото. Подписчики увидят упражнения, подходы и рекорды.' : 'Для публикации необходимо создать профиль.'}</p>
          </div>
          <Button variant="primary" className="w-full" onClick={start}>{profile ? 'Опубликовать' : 'Создать профиль'}</Button>
        </Card>
      ) : (
        <>
        {onlyMe && <p className="flex items-center gap-2 px-1 text-sm text-muted"><EyeOffIcon size={18} className="shrink-0" />Тренировка видна только вам.</p>}
        <Button className="w-full bg-card shadow-soft" onClick={start}>Опубликовать в ленте</Button>
        </>
      )}
      <Sheet open={open} onClose={() => setOpen(false)} title="Публикация">
        <PublishForm session={session} me={profile?.user_id ?? ''} isPrivate={!!profile?.is_private} onDone={() => setOpen(false)} />
      </Sheet>
    </>
  )
}

function PublishForm({ session, me, isPrivate, onDone }: { session: Session; me: string; isPrivate: boolean; onDone: () => void }) {
  const [title, setTitle] = useState(session.dayName ?? 'Тренировка')
  const [notes, setNotes] = useState(session.notes)
  const [photos, setPhotos] = useState<Photo[]>([])
  const [visibility, setVisibility] = useState<Exclude<Visibility, 'me'>>(session.visibility === 'followers' ? 'followers' : 'all')
  const [busy, setBusy] = useState<string | null>(null)

  const publish = async () => {
    setBusy('Публикация…')
    try {
      await publishSession(session, { title, notes, photos, visibility })
      await db.sessions.update(session.id!, { visibility })
      onDone()
    } catch (e) {
      setBusy(null)
      await alertDialog('Не удалось выполнить', (e as Error).message)
    }
  }

  return (
    <div className="space-y-3">
      <Field label="Название"><input className={inputCls} value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} /></Field>
      <MentionArea me={me} className={areaCls} value={notes} onChange={setNotes} placeholder="Описание. Введите @, чтобы отметить участника." />
      <PhotoPicker photos={photos} onChange={setPhotos} onBusy={(on) => setBusy(on ? 'Обработка фото…' : null)} />
      <VisibilityPicker value={visibility} onChange={setVisibility} isPrivate={isPrivate} options={POST_VISIBILITY} />
      <p className="text-sm text-muted">Данные о месте съёмки удаляются из фото. Публикация хранится 30 дней, тренировка остаётся в вашей истории.</p>
      <Button variant="primary" className="min-h-14 w-full text-lg" disabled={!!busy} onClick={publish}>{busy ?? 'Опубликовать'}</Button>
    </div>
  )
}
