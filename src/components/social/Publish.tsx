import { useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/db'
import type { Session } from '../../db/types'
import { isPublished, publishSession } from '../../cloud/publish'
import { POST_PHOTOS_MAX } from '../../cloud/social'
import { DAY } from '../../lib/dates'
import { compressPhoto, POST_PHOTO_SIDE, type Photo } from '../../lib/photo'
import { go } from '../../router'
import { alertDialog } from '../dialog'
import { CameraIcon, CloseIcon, FeedIcon, NextIcon } from '../icons'
import { Button, Card, Field, IconButton, Sheet, areaCls, inputCls } from '../ui'
import { QueuedPost } from './QueueNote'
import { useMe } from './states'
import { useBlobUrl } from './useBlobUrl'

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
  const fresh = Date.now() - (session.finishedAt ?? session.startedAt) < 2 * DAY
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
        <Button className="w-full bg-card shadow-soft" onClick={start}>Опубликовать в ленте</Button>
      )}
      <Sheet open={open} onClose={() => setOpen(false)} title="Публикация">
        <PublishForm session={session} isPrivate={!!profile?.is_private} onDone={() => setOpen(false)} />
      </Sheet>
    </>
  )
}

function PublishForm({ session, isPrivate, onDone }: { session: Session; isPrivate: boolean; onDone: () => void }) {
  const [title, setTitle] = useState(session.dayName ?? 'Тренировка')
  const [notes, setNotes] = useState(session.notes)
  const [photos, setPhotos] = useState<Photo[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const file = useRef<HTMLInputElement>(null)

  const pick = async (files: File[]) => {
    const room = POST_PHOTOS_MAX - photos.length
    setBusy('Обработка фото…')
    let failed = 0
    // one after another: several camera photos at once may not fit into the memory of a phone
    for (const f of files.slice(0, room)) {
      try {
        const p = await compressPhoto(f, POST_PHOTO_SIDE)
        setPhotos((all) => [...all, p])
      } catch {
        failed++
      }
    }
    setBusy(null)
    if (failed) await alertDialog('Не все фото добавлены', `Не удалось открыть: ${failed}. Выберите другие снимки.`)
    else if (files.length > room) await alertDialog(`Не более ${POST_PHOTOS_MAX} фото`, 'Лишние не добавлены.')
  }
  const publish = async () => {
    setBusy('Публикация…')
    try {
      await publishSession(session, { title, notes, photos })
      onDone()
    } catch (e) {
      setBusy(null)
      await alertDialog('Не удалось выполнить', (e as Error).message)
    }
  }

  return (
    <div className="space-y-3">
      <Field label="Название"><input className={inputCls} value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} /></Field>
      <Field label="Заметка (видна другим участникам)"><textarea className={areaCls} value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} /></Field>
      <div className="grid grid-cols-4 gap-2">
        {photos.map((p, i) => <Thumb key={i} photo={p} onRemove={() => setPhotos(photos.filter((x) => x !== p))} />)}
        {photos.length < POST_PHOTOS_MAX && (
          <button className="flex aspect-square flex-col items-center justify-center gap-1 rounded-2xl bg-card2 text-xs font-medium text-muted" disabled={!!busy} onClick={() => file.current?.click()}><CameraIcon />Фото</button>
        )}
      </div>
      <input ref={file} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { void pick([...(e.target.files ?? [])]); e.target.value = '' }} />
      <p className="text-sm text-muted">{isPrivate ? 'Публикация доступна принятым подписчикам.' : 'Публикация доступна всем участникам приложения.'} Данные о месте съёмки удаляются из фото. Публикация хранится 30 дней, тренировка остаётся в вашей истории.</p>
      <Button variant="primary" className="min-h-14 w-full text-lg" disabled={!!busy} onClick={publish}>{busy ?? 'Опубликовать'}</Button>
    </div>
  )
}

function Thumb({ photo, onRemove }: { photo: Photo; onRemove: () => void }) {
  const url = useBlobUrl(photo)
  return (
    <div className="rise relative aspect-square">
      {url && <img src={url} alt="" className="h-full w-full rounded-2xl object-cover" />}
      <IconButton label="Убрать фото" className="absolute -top-2 -right-2 h-9! w-9! bg-card text-fg shadow-soft" onClick={onRemove}><CloseIcon size={16} /></IconButton>
    </div>
  )
}
