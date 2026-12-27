import { useState, type FormEvent, type ReactNode } from 'react'
import { canOpen, deleteAllCopies, encryptWith, isFresh, myCopies, restoreCopy, saveNow, stopEncrypting, turnOff, turnOn, unlockWith, useBackupState, type BackupState } from '../cloud/backup'
import type { CopyInfo } from '../cloud/backupServer'
import { accessOf, useCloud } from '../cloud/cloud'
import { toCloudError } from '../cloud/errors'
import { useRemote } from '../cloud/remoteData'
import { db } from '../db/db'
import { fmtAgo } from '../lib/dates'
import { plural } from '../lib/plural'
import { WrongPassword } from '../lib/vault'
import { go } from '../router'
import { alertDialog, confirmDialog } from './dialog'
import { CloudIcon, LockIcon, NextIcon } from './icons'
import { Problem } from './social/states'
import { Button, Card, Field, SectionTitle, Sheet, Skeleton, Toggle, inputCls } from './ui'

const PASSWORD_MIN = 8
const count = (n: number) => `${n} ${plural(n, 'тренировка', 'тренировки', 'тренировок')}`
const when = (ts: string | number) => new Date(ts).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
const size = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} КБ` : `${(n / 1024 / 1024).toFixed(1)} МБ`)

/** Shows what went wrong; a problem that needs an answer is asked about */
async function settle(s: BackupState) {
  if (s.problem?.kind !== 'shrunk') return
  if (await confirmDialog('Тренировок стало намного меньше', { text: `${s.problem.text}. Если сохранить, копия за сегодня заменится. Если данные пропали, лучше сначала восстановить их из облака.`, ok: 'Всё равно сохранить', danger: true })) await saveNow(true)
}

function usePasswordSheet() {
  const [ask, setAsk] = useState<{ fresh: boolean; run: (p: string) => Promise<void> } | null>(null)
  const sheet = (
    <Sheet open={!!ask} onClose={() => setAsk(null)} title={ask?.fresh ? 'Пароль резервной копии' : 'Введите пароль резервной копии'}>
      {ask && <PasswordForm fresh={ask.fresh} onSubmit={async (p) => { await ask.run(p); setAsk(null) }} />}
    </Sheet>
  )
  return { sheet, askPassword: (fresh: boolean, run: (p: string) => Promise<void>) => setAsk({ fresh, run }) }
}

function PasswordForm({ fresh, onSubmit }: { fresh: boolean; onSubmit: (p: string) => Promise<void> }) {
  const [one, setOne] = useState('')
  const [two, setTwo] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (fresh && one.length < PASSWORD_MIN) return setError(`Минимальная длина: ${PASSWORD_MIN} знаков`)
    if (fresh && one !== two) return setError('Пароли не совпадают')
    setBusy(true)
    setError(null)
    try {
      await onSubmit(one)
    } catch (e) {
      setError(e instanceof WrongPassword ? 'Пароль не подошёл' : toCloudError(e).message)
      setBusy(false)
    }
  }
  return (
    <form noValidate className="space-y-3" onSubmit={submit}>
      {fresh ? (
        <div className="space-y-1 rounded-2xl bg-card2 p-3 text-sm ring-1 ring-danger/60">
          <p className="font-bold">Забытый пароль восстановить невозможно.</p>
          <p className="text-muted">Пароль не известен никому, включая владельца приложения. Без него открыть копию на новом телефоне не удастся. Запишите пароль и храните его в надёжном месте.</p>
        </div>
      ) : (
        <p className="text-sm text-muted">Введите пароль, заданный для резервной копии. Он отличается от пароля аккаунта.</p>
      )}
      <Field label={fresh ? 'Новый пароль (не менее 8 знаков)' : 'Пароль резервной копии'}><input className={inputCls} type="password" autoComplete="off" autoCapitalize="none" value={one} onChange={(e) => setOne(e.target.value)} /></Field>
      {fresh && <Field label="Повторите пароль"><input className={inputCls} type="password" autoComplete="off" autoCapitalize="none" value={two} onChange={(e) => setTwo(e.target.value)} /></Field>}
      <p role="alert" className="text-sm text-danger empty:hidden">{error}</p>
      <Button type="submit" variant="primary" className="min-h-14 w-full" disabled={busy || !one}>{busy ? 'Подождите…' : fresh ? 'Зашифровать' : 'Открыть'}</Button>
    </form>
  )
}

/** Restoring asks for a clear yes with both numbers, and for the password when it is needed */
function useRestore(askPassword: ReturnType<typeof usePasswordSheet>['askPassword'], onDone?: () => void) {
  return async (c: CopyInfo) => {
    const mine = await db.sessions.where('status').equals('done').filter((x) => !x.isDemo).count()
    const active = await db.sessions.where('status').equals('active').count()
    const text = `Копия от ${when(c.updated_at)}: ${count(c.workouts)}. На этом телефоне сейчас: ${count(mine)}. Все данные на телефоне будут заменены${active ? ', включая начатую тренировку' : ''}.`
    if (!(await confirmDialog('Восстановить из облака?', { text, ok: 'Заменить', danger: true }))) return
    const run = async (password?: string) => {
      await restoreCopy(c, password)
      onDone?.()
      void alertDialog('Данные восстановлены', `${count(c.workouts)} снова на этом телефоне.`)
    }
    if (!(await canOpen(c))) return askPassword(false, run)
    try {
      await run()
    } catch (e) {
      if (e instanceof WrongPassword) return askPassword(false, run)
      await alertDialog('Не удалось выполнить', toCloudError(e).message)
    }
  }
}

export function CloudBackupBlock() {
  const s = useBackupState()
  const [busy, setBusy] = useState(false)
  const [list, setList] = useState(false)
  const { sheet, askPassword } = usePasswordSheet()
  const act = async (f: () => Promise<unknown>) => {
    setBusy(true)
    try {
      await f()
    } catch (e) {
      await alertDialog('Не удалось выполнить', toCloudError(e).message)
    } finally {
      setBusy(false)
    }
  }
  const unlock = () => askPassword(false, async (p) => { await unlockWith(p); await settle(await saveNow()) })
  const on = !!s?.on

  return (
    <>
      <SectionTitle>Копия в облаке</SectionTitle>
      <Card className="space-y-3">
        <Toggle label="Сохранять автоматически" checked={on} onChange={(v) => !busy && act(async () => (v ? settle(await turnOn()) : turnOff()))} />
        <p className="text-sm text-muted">
          {on ? 'Копия создаётся после каждой тренировки. Хранятся три последние, по одной за день. Фото и ключ ИИ в копию не входят.' : 'При утере телефона вы сможете восстановить тренировки, программы и замеры. Другим участникам копия недоступна.'}
        </p>
        {on && <Status s={s!} busy={busy} />}
        {s?.problem?.kind === 'locked' && <Button variant="primary" className="w-full" disabled={busy} onClick={unlock}>Ввести пароль резервной копии</Button>}
        {s?.problem?.kind === 'shrunk' && <Button className="w-full" disabled={busy} onClick={() => act(() => settle(s))}>Выбрать действие</Button>}
        {on && (
          <>
            <Toggle
              label="Шифровать паролем"
              checked={!!s?.encrypted}
              onChange={(v) => {
                if (busy) return
                if (v) askPassword(true, async (p) => { await encryptWith(p); void act(async () => settle(await saveNow())) })
                else void act(async () => {
                  if (!(await confirmDialog('Отключить шифрование?', { text: 'Новые копии будут без пароля. Копии с паролем постепенно заменятся новыми.', ok: 'Отключить', danger: true }))) return
                  await stopEncrypting()
                  await settle(await saveNow())
                })
              }}
            />
            <p className="flex gap-2 text-sm text-muted">
              <LockIcon size={18} className="mt-0.5 shrink-0" />
              <span>{s?.encrypted ? 'Открыть копию можно только с паролем. Если вы его забудете, восстановить копию будет невозможно.' : 'Копия без пароля: другим участникам она недоступна, но владелец сервера технически может её открыть.'}</span>
            </p>
          </>
        )}
        <Button variant={on ? 'primary' : 'secondary'} className="w-full" disabled={busy || s === undefined} onClick={() => act(async () => settle(await saveNow()))}>{busy ? 'Сохранение…' : 'Сохранить сейчас'}</Button>
        <Button className="w-full" disabled={busy} onClick={() => setList(true)}>Восстановить из облака</Button>
      </Card>
      <Sheet open={list} onClose={() => setList(false)} title="Копии в облаке">
        {list && <Copies onDone={() => setList(false)} />}
      </Sheet>
      {sheet}
    </>
  )
}

function Status({ s, busy }: { s: BackupState; busy: boolean }) {
  if (busy) return <p className="text-sm font-medium">Сохранение…</p>
  if (s.problem) return <p className="text-sm font-medium text-danger">{s.problem.kind === 'failed' ? 'Не удалось сохранить' : 'Копии приостановлены'}: {s.problem.text}.</p>
  if (!s.lastAt) return <p className="text-sm font-medium">Первая копия будет создана при подключении к интернету.</p>
  return (
    <p className="text-sm font-medium">
      Сохранено: {fmtAgo(s.lastAt)}{s.workouts !== undefined && `, ${count(s.workouts)}`}.{s.dirtyAt ? ' Новые изменения ждут отправки.' : ''}
    </p>
  )
}

function Copies({ onDone }: { onDone: () => void }) {
  const copies = useRemote('backups', myCopies)
  const { sheet, askPassword } = usePasswordSheet()
  const restore = useRestore(askPassword, onDone)
  if (!copies.data || copies.error) return copies.error ? <Problem error={copies.error} onRetry={copies.reload} /> : <Skeleton heights={[76, 76]} />
  if (!copies.data.length) return <p className="py-6 text-center text-muted">В облаке пока нет ни одной копии.</p>
  const wipe = async () => {
    if (!(await confirmDialog('Удалить все копии из облака?', { text: 'Это действие необратимо. Данные на телефоне сохранятся, автоматическое копирование будет отключено.', ok: 'Удалить', danger: true }))) return
    try {
      await deleteAllCopies()
      onDone()
    } catch (e) {
      await alertDialog('Не удалось выполнить', toCloudError(e).message)
    }
  }
  return (
    <div className="space-y-2">
      {copies.data.map((c) => (
        <button key={c.id} className="tap flex min-h-16 w-full items-center gap-3 rounded-2xl bg-card2 px-4 py-3 text-left" onClick={() => void restore(c)}>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">{when(c.updated_at)}</span>
            <span className="block text-sm text-muted">{count(c.workouts)} · {size(c.size)}{c.crypto ? ' · с паролем' : ''}</span>
          </span>
          {c.crypto && <LockIcon size={20} className="shrink-0 text-muted" />}
          <NextIcon size={20} className="shrink-0 text-muted" />
        </button>
      ))}
      <Button variant="danger" className="w-full" onClick={wipe}>Удалить все копии</Button>
      {sheet}
    </div>
  )
}

/** Home screen: one question, asked once, or a problem that needs the person. Otherwise its content: the reminder to download a file. */
export function HomeBackup({ workouts, children }: { workouts: number; children: ReactNode }) {
  const s = useBackupState()
  const signedIn = accessOf(useCloud()) === 'in'
  if (!signedIn || s === undefined) return children
  if (s === null) return <Offer workouts={workouts}>{children}</Offer>
  if (!s.on || !s.problem || (s.problem.kind === 'failed' && isFresh(s))) return children
  return (
    <Note title="Копия в облаке не сохраняется" text={`${s.problem.text}.`}>
      <Button className="w-full" onClick={() => go('/settings')}>В настройки</Button>
    </Note>
  )
}

function Offer({ workouts, children }: { workouts: number; children: ReactNode }) {
  // the question makes sense only when the server can keep copies: otherwise this fails and nothing is shown
  const copies = useRemote('backups', myCopies)
  const [busy, setBusy] = useState(false)
  const { sheet, askPassword } = usePasswordSheet()
  const restore = useRestore(askPassword)
  const saved = copies.data?.[0]
  if (!copies.data || copies.error || (!workouts && !saved?.workouts)) return children
  const lost = !!saved && workouts < saved.workouts
  const start = async () => {
    setBusy(true)
    try {
      const s = await turnOn()
      if (s.problem?.kind === 'locked') askPassword(false, async (p) => { await unlockWith(p); await settle(await saveNow()) })
      else await settle(s)
    } catch (e) {
      await alertDialog('Не удалось выполнить', toCloudError(e).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <Note
        title={lost ? 'В облаке есть копия' : 'Хранить копию в облаке?'}
        text={lost ? `От ${when(saved.updated_at)}, ${count(saved.workouts)}. Вы можете восстановить все данные на этом телефоне.` : 'При утере телефона вы сможете восстановить тренировки на новом. Другим участникам копия недоступна, в настройках её можно защитить паролем.'}
      >
        <div className="flex gap-2">
          <Button variant="primary" className="flex-1" disabled={busy} onClick={() => (lost ? void restore(saved) : void start())}>{busy ? 'Сохранение…' : lost ? 'Восстановить' : 'Включить'}</Button>
          <Button className="flex-1" disabled={busy} onClick={() => void turnOff()}>Не сейчас</Button>
        </div>
      </Note>
      {sheet}
    </>
  )
}

const Note = ({ title, text, children }: { title: string; text: string; children: ReactNode }) => (
  <Card className="space-y-3 ring-1 ring-accent/50">
    <div className="flex gap-3">
      <CloudIcon className="shrink-0 text-accent" />
      <div>
        <p className="font-bold tracking-tight">{title}</p>
        <p className="text-sm text-muted">{text}</p>
      </div>
    </div>
    {children}
  </Card>
)
