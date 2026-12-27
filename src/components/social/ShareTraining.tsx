import { useState } from 'react'
import { toCloudError } from '../../cloud/errors'
import type { Profile } from '../../cloud/social'
import { setSharing } from '../../cloud/training'
import { updateSettings, useSettings } from '../../db/settings'
import { alertDialog } from '../dialog'
import { Button, Card, Toggle } from '../ui'

const who = (p?: Profile) => (p?.is_private ? 'История доступна только принятым подписчикам.' : 'История доступна всем участникам приложения.')
const change = async (on: boolean) => {
  try {
    await setSharing(on)
  } catch (e) {
    const err = toCloudError(e)
    await alertDialog('Не удалось выполнить', err.kind === 'setup' ? 'На сервере ещё нет таблицы для истории. Владельцу необходимо повторно выполнить social.sql.' : err.message)
  }
}

/** Asked once: nobody's history is shown without a clear yes */
export function ShareTrainingCard({ profile }: { profile: Profile }) {
  const { shareTraining } = useSettings()
  const [busy, setBusy] = useState(false)
  if (shareTraining !== undefined) return null
  return (
    <Card className="space-y-3 ring-1 ring-accent/50">
      <div>
        <p className="text-lg font-bold tracking-tight">Открыть историю тренировок?</p>
        <p className="text-sm text-muted">В профиле появятся график, программы и все прошлые тренировки с весами, другие участники смогут сравнить с вами результаты. Заметки и замеры тела не отправляются. {who(profile)}</p>
      </div>
      <div className="flex gap-2">
        <Button variant="primary" className="flex-1" disabled={busy} onClick={() => { setBusy(true); void change(true).finally(() => setBusy(false)) }}>{busy ? 'Отправка…' : 'Открыть'}</Button>
        <Button className="flex-1" disabled={busy} onClick={() => updateSettings({ shareTraining: false })}>Не сейчас</Button>
      </div>
    </Card>
  )
}

export function ShareTrainingToggle({ profile }: { profile?: Profile }) {
  const { shareTraining } = useSettings()
  return (
    <>
      <Toggle label="История и программы в профиле" checked={!!shareTraining} onChange={(v) => void change(v)} />
      <p className="text-sm text-muted">{shareTraining ? `Участники видят прошлые тренировки с весами и могут сравнить с вами результаты. ${who(profile)}` : 'Участники видят только публикации в ленте.'}</p>
    </>
  )
}
