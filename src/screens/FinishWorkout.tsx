import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { beginFinishing, completeWorkout, discardWorkout, getActiveSession, getFinishing, saveFinishing, type Finishing } from '../db/workout'
import type { Session, Visibility } from '../db/types'
import { publishSession } from '../cloud/publish'
import { sendTraining } from '../cloud/training'
import { backupSoon } from '../cloud/backup'
import { Button, Card, Field, Header, IconButton, Page, Rolling, Skeleton, Toggle, inputCls, tons } from '../components/ui'
import { alertDialog, confirmDialog } from '../components/dialog'
import { CloseIcon, NextIcon, UserIcon } from '../components/icons'
import { MentionArea } from '../components/social/Mentions'
import { PhotoPicker } from '../components/social/PhotoPicker'
import { useMe } from '../components/social/states'
import { VISIBILITY, VisibilityPicker } from '../components/social/VisibilityPicker'
import { fromInputValue, toInputValue } from '../lib/datetime'
import { fmtDuration } from '../lib/dates'
import { dayChanges, dayFromSession, dayOf } from '../lib/programUpdate'
import { sessionSetCount, sessionVolume } from '../lib/stats'
import { stopTimer } from '../lib/timer'
import { go, replace } from '../router'

/** The last step of a workout: name, description, photos, who sees it. Until "save" the workout stays active. */
export function FinishScreen() {
  const [data, setData] = useState<{ session: Session; choice: Finishing } | null>(null)
  useEffect(() => {
    void getActiveSession().then(async (session) => {
      if (!session) return replace('/')
      setData({ session, choice: (await getFinishing(session.id!)) ?? (await beginFinishing(session.id!)) })
    })
  }, [])
  if (!data)
    return (
      <>
        <Header title="Сохранение" backBtn />
        <Page><Skeleton heights={[200, 100, 100]} /></Page>
      </>
    )
  return <Form first={data.session} start={data.choice} />
}

function Form({ first, start }: { first: Session; start: Finishing }) {
  const { signedIn, profile } = useMe()
  const exercises = useLiveQuery(async () => new Map((await db.exercises.toArray()).map((e) => [e.id!, e])), [])
  const program = useLiveQuery(async () => (first.programId != null ? await db.programs.get(first.programId) : undefined), [first.programId])
  const [session, setSession] = useState({ ...first, dayName: first.dayName ?? 'Тренировка' })
  const [choice, setChoice] = useState(start)
  const [photosBusy, setPhotosBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const over = useRef(false) // saved or deleted: nothing may be written any more

  // every change is kept at once, like in the workout itself
  const edit = (patch: Partial<Pick<Session, 'dayName' | 'notes' | 'startedAt'>>) => {
    setSession((s) => ({ ...s, ...patch }))
    if (!over.current) void db.sessions.update(first.id!, patch)
  }
  const choose = (patch: Partial<Finishing>) => setChoice((c) => ({ ...c, ...patch }))
  useEffect(() => {
    if (choice !== start && !over.current) void saveFinishing(choice)
  }, [choice, start])

  const hasSets = session.exercises.some((e) => e.sets.some((s) => s.done))
  const canPublish = signedIn && !!profile && hasSets
  const publishing = canPublish && choice.visibility !== 'me'
  const badTime = choice.finishedAt < session.startedAt
  const day = dayOf(session, program)
  const { next, changes } = useMemo(() => {
    if (!day || !exercises) return { next: [], changes: [] }
    const next = dayFromSession(day.exercises, session.exercises, exercises)
    return { next, changes: next.length ? dayChanges(day.exercises, next, exercises) : [] }
  }, [day, exercises, session.exercises])

  const save = async () => {
    if (over.current || photosBusy || badTime) return
    over.current = true
    setSaving(true)
    const dayName = session.dayName.trim() || 'Тренировка'
    try {
      await completeWorkout({ ...session, dayName, notes: session.notes.trim() }, choice, choice.updateProgram && changes.length ? next : undefined)
    } catch (e) {
      over.current = false
      setSaving(false)
      return alertDialog('Не удалось сохранить', `${(e as Error).message}. Тренировка остаётся активной, повторите попытку.`)
    }
    stopTimer()
    // from here on the workout is safe, nothing below may get in its way
    if (publishing) {
      try {
        const saved = await db.sessions.get(first.id!)
        await publishSession(saved!, { title: dayName, notes: session.notes, photos: choice.photos, visibility: choice.visibility as Exclude<Visibility, 'me'> })
      } catch (e) {
        await alertDialog('Тренировка сохранена, но не опубликована', `${(e as Error).message}. Опубликовать её можно на следующем экране.`)
      }
    }
    void sendTraining().catch(() => undefined)
    void backupSoon().catch(() => undefined)
    replace(`/history/${first.id}`, '/workout')
  }

  const discard = async () => {
    if (!(await confirmDialog('Удалить тренировку?', { text: 'Она не сохранится в истории.', ok: 'Удалить', danger: true }))) return
    over.current = true
    stopTimer()
    await discardWorkout(first.id!)
    replace('/', '/workout')
  }

  const setTime = (key: 'start' | 'end', value: string) => {
    const ts = fromInputValue(value)
    if (Number.isNaN(ts) || ts > Date.now() + 60000) return
    if (key === 'start') edit({ startedAt: ts })
    else choose({ finishedAt: ts })
  }
  const off = saving || photosBusy || badTime

  return (
    <>
      <Header title="Сохранение" backBtn right={<Button variant="ghost" className="shrink-0" disabled={off} onClick={save}>Сохранить</Button>} />
      <Page>
        <Card className="space-y-2">
          <div className="flex items-center gap-1">
            <input
              className="h-12 min-w-0 flex-1 bg-transparent text-2xl font-bold tracking-tight outline-none"
              value={session.dayName}
              maxLength={80}
              placeholder="Название тренировки"
              aria-label="Название тренировки"
              enterKeyHint="done"
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
              onChange={(e) => edit({ dayName: e.target.value })}
            />
            {session.dayName && <IconButton label="Очистить название" className="-mr-2 text-muted" onClick={() => edit({ dayName: '' })}><CloseIcon size={20} /></IconButton>}
          </div>
          <MentionArea
            me={canPublish ? profile.user_id : null}
            value={session.notes}
            onChange={(notes) => edit({ notes })}
            className="min-h-24 w-full resize-none rounded-2xl bg-card2 p-3 outline-none focus:ring-2 focus:ring-accent"
            placeholder={canPublish ? 'Как прошла тренировка? Введите @, чтобы отметить участника.' : 'Как прошла тренировка?'}
          />
          {publishing && <p className="text-sm text-muted">Описание войдёт в публикацию.</p>}
        </Card>

        <Card>
          <div className="flex justify-between gap-2 text-xs text-muted">
            <p>Время<Rolling text={badTime ? '—' : fmtDuration(choice.finishedAt - session.startedAt)} className="block text-xl font-bold tracking-tight text-accent" /></p>
            <p>Тоннаж<Rolling text={tons(sessionVolume(session))} className="block text-xl font-bold tracking-tight text-fg" /></p>
            <p>Подходы<Rolling text={String(sessionSetCount(session))} className="block text-xl font-bold tracking-tight text-fg" /></p>
          </div>
          {!hasSets && <p className="mt-3 text-sm text-warn">Выполненных подходов нет: в истории сохранятся только дата и описание.</p>}
        </Card>

        {publishing && <Card><PhotoPicker photos={choice.photos} onBusy={setPhotosBusy} onChange={(f) => setChoice((c) => ({ ...c, photos: f(c.photos) }))} /></Card>}

        {canPublish && (
          <Card>
            <p className="mb-2 font-semibold">Видимость</p>
            <VisibilityPicker value={choice.visibility} onChange={(visibility) => choose({ visibility })} isPrivate={profile.is_private} options={VISIBILITY} />
            {choice.visibility === 'me' && choice.photos.length > 0 && <p className="mt-2 text-sm text-warn">Фото добавляются только к публикации и не сохранятся.</p>}
          </Card>
        )}
        {signedIn && profile === null && (
          <Card className="flex items-center gap-3" onClick={() => go('/profile/edit')}>
            <UserIcon className="shrink-0 text-accent" />
            <span className="flex-1 text-sm">Создайте профиль, чтобы публиковать тренировки в ленте.</span>
            <NextIcon size={20} className="shrink-0 text-muted" />
          </Card>
        )}

        <Card className="space-y-3">
          <Field label="Начало"><input type="datetime-local" className={inputCls} value={toInputValue(session.startedAt)} onChange={(e) => setTime('start', e.target.value)} /></Field>
          <Field label="Окончание"><input type="datetime-local" className={inputCls} value={toInputValue(choice.finishedAt)} onChange={(e) => setTime('end', e.target.value)} /></Field>
          {badTime && <p role="alert" className="text-sm text-danger">Окончание не может быть раньше начала.</p>}
        </Card>

        {day && (
          <Card className="space-y-1">
            <p className="font-semibold">Программа «{program!.name}»</p>
            <Toggle label={`Засчитать как «${day.name}»`} checked={choice.countDay} onChange={(countDay) => choose({ countDay })} />
            {!choice.countDay && <p className="pb-2 text-sm text-muted">В следующий раз приложение снова предложит этот день.</p>}
            {changes.length > 0 && (
              <>
                <Toggle label="Обновить программу" checked={choice.updateProgram} onChange={(updateProgram) => choose({ updateProgram })} />
                <p className="text-sm text-muted">Отличия от программы: {changes.join(', ')}. {choice.updateProgram ? 'День программы станет таким, как сегодня.' : 'Программа останется прежней.'}</p>
              </>
            )}
          </Card>
        )}

        <Button variant="primary" className="min-h-14 w-full text-lg" disabled={off} onClick={save}>
          {saving ? 'Сохранение…' : photosBusy ? 'Обработка фото…' : publishing ? 'Сохранить и опубликовать' : 'Сохранить тренировку'}
        </Button>
        <Button variant="danger" className="w-full" disabled={saving} onClick={discard}>Удалить тренировку</Button>
      </Page>
    </>
  )
}
