import { useRef, useState } from 'react'
import { useCloud, rememberProfile } from '../cloud/cloud'
import { CloudError } from '../cloud/errors'
import { forget, keep } from '../cloud/remoteData'
import { createProfile, removeAvatar, updateProfile, uploadAvatar, type Profile } from '../cloud/social'
import { alertDialog } from '../components/dialog'
import { CameraIcon } from '../components/icons'
import { Avatar } from '../components/social/Avatar'
import { useBlobUrl } from '../components/social/useBlobUrl'
import { Problem, useMe } from '../components/social/states'
import { Button, Card, Field, Header, Page, Skeleton, Toggle, areaCls, inputCls } from '../components/ui'
import { USERNAME } from '../lib/account'
import { AVATAR_SIDE, compressPhoto, type Photo } from '../lib/photo'
import { back, go } from '../router'

export function ProfileEdit() {
  const me = useMe()
  return (
    <>
      <Header title={me.profile ? 'Мой профиль' : 'Новый профиль'} backBtn />
      <Page>
        {me.id && me.profile !== undefined ? (
          <Form key={me.id} id={me.id} profile={me.profile} />
        ) : me.error ? (
          <Problem error={me.error} onRetry={me.reload} />
        ) : me.signedIn ? (
          <Skeleton heights={[160, 280]} />
        ) : (
          <Card className="space-y-3"><p>Сначала войдите в аккаунт.</p><Button variant="primary" className="w-full" onClick={() => go('/login')}>Войти</Button></Card>
        )}
      </Page>
    </>
  )
}

function Form({ id, profile }: { id: string; profile: Profile | null }) {
  const cloud = useCloud()
  const [username, setUsername] = useState(profile?.username ?? '')
  const [name, setName] = useState(profile?.display_name ?? '')
  const [bio, setBio] = useState(profile?.bio ?? '')
  const [isPrivate, setPrivate] = useState(profile?.is_private ?? false)
  const [photo, setPhoto] = useState<Photo | null>(null)
  const [busy, setBusy] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const preview = useBlobUrl(photo)
  const badName = username.length > 0 && !USERNAME.test(username)

  const pick = async (f?: File) => {
    if (!f) return
    try {
      setPhoto(await compressPhoto(f, AVATAR_SIDE, true))
    } catch (e) {
      await alertDialog('Не удалось выполнить', (e as Error).message)
    }
  }

  const save = async () => {
    setBusy(true)
    let uploaded: string | null = null
    try {
      if (photo) uploaded = await uploadAvatar(id, photo)
      const next = { username, display_name: name.trim(), bio: bio.trim(), is_private: isPrivate, avatar_path: uploaded ?? profile?.avatar_path ?? null }
      await (profile ? updateProfile(id, next) : createProfile(next))
      if (uploaded && profile?.avatar_path) void removeAvatar(profile.avatar_path)
      const saved = { ...next, user_id: id }
      rememberProfile(saved)
      forget()
      keep(`me:${id}`, saved)
      if (profile) back()
      else location.replace('#/feed')
    } catch (e) {
      if (uploaded) void removeAvatar(uploaded)
      const err = e as CloudError
      await alertDialog(err.kind === 'taken' ? 'Имя пользователя занято' : 'Не удалось сохранить', err.kind === 'taken' ? 'Выберите другое имя.' : err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Card className="flex flex-col items-center gap-3 p-5">
        <button className="relative rounded-full" aria-label="Выбрать фото профиля" onClick={() => file.current?.click()}>
          {preview ? <img src={preview} alt="" className="h-28 w-28 rounded-full object-cover" /> : <Avatar person={{ username: username || '?', display_name: name, avatar_path: profile?.avatar_path ?? null }} size={112} />}
          <span className="absolute -right-1 -bottom-1 flex h-11 w-11 items-center justify-center rounded-full bg-accent text-on-accent shadow-soft"><CameraIcon size={22} /></span>
        </button>
        <input ref={file} type="file" accept="image/*" className="hidden" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = '' }} />
        {cloud.email && <p className="text-sm text-muted">Почту {cloud.email} другие участники не видят</p>}
      </Card>
      <Card className="space-y-3">
        <Field label="Имя пользователя">
          <input className={inputCls} value={username} maxLength={20} autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off" placeholder="например, ivan_lift" onChange={(e) => setUsername(e.target.value.trim())} />
        </Field>
        <p className={`text-sm ${badName ? 'text-danger' : 'text-muted'}`}>От 3 до 20 знаков: латинские буквы, цифры, точка и подчёркивание.</p>
        <Field label="Имя">
          <input className={inputCls} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="О себе">
          <textarea className={areaCls} value={bio} maxLength={200} onChange={(e) => setBio(e.target.value)} />
        </Field>
      </Card>
      <Card>
        <Toggle label="Закрытый профиль" checked={isPrivate} onChange={setPrivate} />
        <p className="text-sm text-muted">{isPrivate ? 'Тренировки видят только участники, чей запрос вы приняли.' : 'Тренировки видят все участники приложения. Посторонние не видят ничего.'}</p>
      </Card>
      <Button variant="primary" className="min-h-14 w-full text-lg" disabled={busy || !USERNAME.test(username)} onClick={save}>{busy ? 'Сохранение…' : profile ? 'Сохранить' : 'Создать профиль'}</Button>
    </>
  )
}
