import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/db'
import type { OutboxPost } from '../../db/types'
import { sendOutbox } from '../../cloud/publish'
import { Button, Card } from '../ui'
import { confirmDialog } from '../dialog'

export const dropQueued = async (p: OutboxPost) => {
  if (await confirmDialog('Не публиковать?', { text: `«${p.title}» не попадёт в ленту. Сама тренировка останется в истории.`, ok: 'Не публиковать', danger: true })) await db.outbox.delete(p.id)
}

/** One post that is not in the feed yet, with the reason */
export function QueuedPost({ post }: { post: OutboxPost }) {
  const [busy, setBusy] = useState(false)
  return (
    <Card className={`space-y-3 ring-1 ${post.error ? 'ring-danger/50' : 'ring-warn/50'}`}>
      <p className="text-sm">
        <b>{post.title}</b> {post.error ? `не опубликована: ${post.error}` : 'ждёт отправки. Публикация произойдёт автоматически при подключении к интернету.'}
      </p>
      <div className="flex gap-2">
        <Button className="flex-1" disabled={busy} onClick={() => { setBusy(true); void sendOutbox(true).finally(() => setBusy(false)) }}>{busy ? 'Отправка…' : 'Отправить сейчас'}</Button>
        <Button variant="danger" disabled={busy} onClick={() => dropQueued(post)}>Отменить</Button>
      </div>
    </Card>
  )
}

export function QueueNote({ userId }: { userId: string }) {
  const posts = useLiveQuery(() => db.outbox.orderBy('createdAt').filter((p) => p.userId === userId).toArray(), [userId], [])
  return <>{posts.map((p) => <QueuedPost key={p.id} post={p} />)}</>
}
