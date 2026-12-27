import { useState } from 'react'
import { toCloudError } from '../../cloud/errors'
import { forget } from '../../cloud/remoteData'
import { follow, unfollow, type FollowStatus } from '../../cloud/social'
import { alertDialog, confirmDialog } from '../dialog'
import { Button } from '../ui'

const TEXT: Record<FollowStatus, string> = { none: 'Подписаться', pending: 'Запрос отправлен', accepted: 'Отписаться' }

export function FollowButton({ me, id, isPrivate, status, onChange }: { me: string; id: string; isPrivate: boolean; status: FollowStatus; onChange: () => Promise<unknown> }) {
  const [busy, setBusy] = useState(false)
  const tap = async () => {
    if (status === 'pending' && !(await confirmDialog('Отозвать запрос?', { ok: 'Отозвать' }))) return
    if (status === 'accepted' && isPrivate && !(await confirmDialog('Отписаться?', { text: 'Это закрытый профиль: для повторной подписки потребуется новый запрос.', ok: 'Отписаться', danger: true }))) return
    setBusy(true)
    try {
      await (status === 'none' ? follow(me, id) : unfollow(me, id))
      // the feed and the lists of both people have changed
      for (const k of ['posts:', 'people:', 'training:']) forget(k)
      await onChange()
    } catch (e) {
      await alertDialog('Не удалось выполнить', toCloudError(e).message)
    } finally {
      setBusy(false)
    }
  }
  return <Button variant={status === 'none' ? 'primary' : 'secondary'} className="flex-1" disabled={busy} onClick={tap}>{TEXT[status]}</Button>
}
