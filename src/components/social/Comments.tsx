import { useState } from 'react'
import { toCloudError } from '../../cloud/errors'
import { useRemote } from '../../cloud/remoteData'
import { addComment, deleteComment, getComments, type Post } from '../../cloud/social'
import { fmtAgo } from '../../lib/dates'
import { go } from '../../router'
import { alertDialog, confirmDialog } from '../dialog'
import { CloseIcon, SendIcon } from '../icons'
import { Card, IconButton, Skeleton } from '../ui'
import { Avatar, personName } from './Avatar'
import { MentionText } from './Mentions'

export function Comments({ post, me, onChange }: { post: Post; me: string; onChange: () => void }) {
  const { data, error, reload } = useRemote(`comments:${post.id}`, () => getComments(post.id))
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)

  const act = async (what: () => Promise<unknown>) => {
    setBusy(true)
    try {
      await what()
      await reload()
      onChange()
    } catch (e) {
      await alertDialog('Не удалось выполнить', toCloudError(e).message)
    } finally {
      setBusy(false)
    }
  }
  const send = () => {
    const t = text.trim()
    // the text is cleared only after the server has it
    if (t && !busy) void act(async () => { await addComment(me, post.id, t); setText('') })
  }

  return (
    <div id="comments" className="scroll-mt-20">
      <Card className="space-y-3">
        <p className="text-lg font-bold tracking-tight">Комментарии</p>
        {!data && !error && <Skeleton heights={[48]} />}
        {!data && error && <p className="text-sm text-muted">{error.message}</p>}
        {data?.length === 0 && <p className="text-sm text-muted">Комментариев пока нет.</p>}
        {data?.map((c) => (
          <div key={c.id} className="flex items-start gap-3">
            <button className="shrink-0 rounded-full" aria-label={personName(c)} onClick={() => go(`/u/${c.user_id}`)}><Avatar person={c} size={36} /></button>
            <div className="min-w-0 flex-1">
              <p className="text-sm"><b>{personName(c)}</b> <span className="text-muted">{fmtAgo(Date.parse(c.created_at))}</span></p>
              <p className="break-words whitespace-pre-wrap"><MentionText text={c.text} /></p>
            </div>
            {(c.user_id === me || post.user_id === me) && (
              <IconButton label="Удалить комментарий" className="-mt-1 -mr-2 text-muted" disabled={busy} onClick={async () => { if (await confirmDialog('Удалить комментарий?', { ok: 'Удалить', danger: true })) await act(() => deleteComment(c.id)) }}><CloseIcon size={18} /></IconButton>
            )}
          </div>
        ))}
        <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); send() }}>
          <input className="h-12 min-w-0 flex-1 rounded-full bg-card2 px-4 outline-none focus:ring-2 focus:ring-accent" value={text} maxLength={500} enterKeyHint="send" placeholder="Ваш комментарий…" aria-label="Комментарий" onChange={(e) => setText(e.target.value)} />
          <button type="submit" aria-label="Отправить" disabled={!text.trim() || busy} className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-accent text-on-accent disabled:opacity-40"><SendIcon /></button>
        </form>
      </Card>
    </div>
  )
}
