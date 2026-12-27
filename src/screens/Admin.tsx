import { useEffect, useState } from 'react'
import { approve, listMembers, listRequests, reject, setRole, showWaiting, type Member, type SignupRequest } from '../cloud/admin'
import { useCloud } from '../cloud/cloud'
import { toCloudError } from '../cloud/errors'
import { useRemote } from '../cloud/remoteData'
import { alertDialog, confirmDialog } from '../components/dialog'
import { CheckIcon, LockIcon } from '../components/icons'
import { Problem, StaleNote } from '../components/social/states'
import { Button, Card, Empty, Header, Page, SectionTitle, Segmented, Skeleton } from '../components/ui'
import { fmtAgo } from '../lib/dates'

/** Requests to join and roles. Only for the owner; the server checks that as well. */
export function AdminScreen() {
  const isOwner = useCloud().role === 'owner'
  return (
    <>
      <Header title="Заявки и участники" backBtn />
      {isOwner ? <Lists /> : <Page><Empty icon={<LockIcon size={30} />} title="Только для владельца">Этот раздел открывается под аккаунтом владельца.</Empty></Page>}
    </>
  )
}

function Lists() {
  const requests = useRemote('admin:requests', listRequests)
  const members = useRemote('admin:members', listMembers)
  const [busy, setBusy] = useState<string | null>(null)
  const count = requests.data?.length
  useEffect(() => {
    if (count !== undefined) showWaiting(count)
  }, [count])

  const act = async (id: string, f: () => Promise<unknown>) => {
    setBusy(id)
    try {
      await f()
    } catch (e) {
      await alertDialog('Не удалось выполнить', toCloudError(e).message)
    }
    await Promise.all([requests.reload(), members.reload()])
    setBusy(null)
  }
  const refuse = async (r: SignupRequest) => {
    if (await confirmDialog(`Отклонить @${r.username}?`, { text: 'Аккаунт будет удалён. Участник сможет подать заявку повторно.', ok: 'Отклонить', danger: true })) await act(r.user_id, () => reject(r.user_id))
  }

  if (!requests.data) return <Page>{requests.error ? <Problem error={requests.error} onRetry={requests.reload} /> : <Skeleton heights={[150, 150]} />}</Page>
  return (
    <Page>
      <StaleNote error={requests.error} />
      <SectionTitle>Заявки</SectionTitle>
      {!requests.data.length && <Empty icon={<CheckIcon size={30} />} title="Новых заявок нет">При поступлении новой заявки на вкладке «Профиль» появится счётчик.</Empty>}
      {requests.data.map((r) => (
        <Card key={r.user_id} className="space-y-3">
          <div className="min-w-0">
            <p className="text-lg font-bold tracking-tight">{r.display_name || r.username}</p>
            <p className="text-sm text-muted">@{r.username} · {fmtAgo(Date.parse(r.created_at))}</p>
            <p className="text-sm break-all">{r.email}</p>
          </div>
          <div className="flex gap-2">
            <Button variant="primary" className="flex-1" disabled={!!busy} onClick={() => act(r.user_id, () => approve(r.user_id))}>{busy === r.user_id ? 'Подождите…' : 'Одобрить'}</Button>
            <Button className="flex-1" disabled={!!busy} onClick={() => refuse(r)}>Отклонить</Button>
          </div>
        </Card>
      ))}
      {requests.data.length > 0 && <p className="px-1 text-sm text-muted">Адрес почты не подтверждён письмом и может принадлежать другому человеку. Одобряйте только тех, кого знаете.</p>}

      <SectionTitle>Участники</SectionTitle>
      {members.data?.map((m) => <MemberCard key={m.user_id} m={m} busy={!!busy} onRole={(role) => act(m.user_id, () => setRole(m.user_id, role))} />)}
      {!members.data && (members.error ? <Problem error={members.error} onRetry={members.reload} /> : <Skeleton heights={[90]} />)}
      <p className="px-1 text-sm text-muted">Участник пользуется общей библиотекой упражнений. Администратор также добавляет в неё упражнения и использует ИИ на сервере.</p>
    </Page>
  )
}

function MemberCard({ m, busy, onRole }: { m: Member; busy: boolean; onRole: (r: 'admin' | 'member') => void }) {
  return (
    <Card className="space-y-3">
      <div className="min-w-0">
        <p className="font-semibold">{m.username ? `@${m.username}` : 'Профиль ещё не создан'}{m.role === 'owner' && ' · владелец'}</p>
        <p className="text-sm break-all text-muted">{m.email}</p>
      </div>
      {m.role !== 'owner' && <Segmented value={m.role} onChange={(r) => !busy && r !== m.role && onRole(r)} options={[['member', 'Участник'], ['admin', 'Администратор']]} />}
    </Card>
  )
}
