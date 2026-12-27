import { useEffect, useRef, useState, type FormEvent } from 'react'
import { accessOf, register, runSync, signIn, useCloud } from '../cloud/cloud'
import { toCloudError } from '../cloud/errors'
import { Brand } from '../components/Brand'
import { alertDialog } from '../components/dialog'
import { CameraIcon, EyeIcon, EyeOffIcon, UserIcon } from '../components/icons'
import { HevyOffer } from '../components/HevyGuide'
import { useBlobUrl } from '../components/social/useBlobUrl'
import { Waiting } from '../components/social/states'
import { Button, Card, Field, Header, IconButton, Page, Segmented, inputCls } from '../components/ui'
import { emailProblem, passwordProblem, usernameProblem } from '../lib/account'
import { AVATAR_SIDE, compressPhoto, type Photo } from '../lib/photo'

/** The first screen of a new phone. An account is never required. */
export function Welcome({ onDone }: { onDone: () => void }) {
  const access = accessOf(useCloud())
  useEffect(() => {
    if (access === 'in') onDone()
  }, [access, onDone])
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-3 px-4 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <div className="px-1 pb-2">
        <h1 className="text-4xl font-bold tracking-tight"><Brand /></h1>
        {access === 'out' && <p className="mt-2 text-muted">Дневник тренировок. Работает без интернета. С аккаунтом доступны лента участников и резервная копия данных в облаке.</p>}
      </div>
      {access === 'out' ? (
        <>
          <AuthForms />
          <Button className="min-h-14 w-full" onClick={onDone}>Продолжить без аккаунта</Button>
        </>
      ) : (
        <>
          <Card><Waiting /></Card>
          {access === 'waiting' && <HevyOffer onGo={onDone} />}
          <Button className="min-h-14 w-full" onClick={onDone}>Перейти к тренировкам</Button>
        </>
      )}
    </main>
  )
}

export function LoginScreen() {
  const access = accessOf(useCloud())
  useEffect(() => {
    if (access === 'in') window.location.replace('#/feed')
  }, [access])
  return (
    <>
      <Header title="Аккаунт" backBtn />
      <Page>{access === 'out' ? <AuthForms /> : access === 'in' ? null : <><Waiting />{access === 'waiting' && <HevyOffer />}</>}</Page>
    </>
  )
}

function AuthForms() {
  const [mode, setMode] = useState<'in' | 'new'>('in')
  return (
    <div className="space-y-3">
      <Segmented value={mode} onChange={setMode} options={[['in', 'Вход'], ['new', 'Регистрация']]} />
      {mode === 'in' ? <SignInForm /> : <RegisterForm />}
    </div>
  )
}

function PasswordInput({ value, onChange, fresh }: { value: string; onChange: (v: string) => void; fresh?: boolean }) {
  const [show, setShow] = useState(false)
  return (
    <div className="flex gap-2">
      <input className={inputCls} type={show ? 'text' : 'password'} autoComplete={fresh ? 'new-password' : 'current-password'} autoCapitalize="none" autoCorrect="off" spellCheck={false} value={value} onChange={(e) => onChange(e.target.value)} />
      <IconButton type="button" label={show ? 'Скрыть пароль' : 'Показать пароль'} className="h-12 w-12 bg-card2 text-muted" onClick={() => setShow(!show)}>{show ? <EyeOffIcon /> : <EyeIcon />}</IconButton>
    </div>
  )
}
const EmailInput = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
  <input className={inputCls} type="email" inputMode="email" autoComplete="username" autoCapitalize="none" autoCorrect="off" value={value} onChange={(e) => onChange(e.target.value)} />
)
const Problem = ({ text }: { text: string | null }) => <p role="alert" className="text-sm text-danger empty:hidden">{text}</p>

function SignInForm() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      if ((await signIn(email, password)) === 'in') void runSync().catch(() => undefined)
    } catch (e) {
      setError(toCloudError(e).message)
      setBusy(false)
    }
  }
  return (
    <Card>
      <form noValidate className="space-y-3" onSubmit={submit}>
        <Field label="Почта"><EmailInput value={email} onChange={setEmail} /></Field>
        <Field label="Пароль"><PasswordInput value={password} onChange={setPassword} /></Field>
        <Problem text={error} />
        <Button type="submit" variant="primary" className="min-h-14 w-full text-lg" disabled={busy || !email || !password}>{busy ? 'Вход…' : 'Войти'}</Button>
      </form>
    </Card>
  )
}

function RegisterForm() {
  const [step, setStep] = useState<1 | 2>(1)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [username, setUsername] = useState('')
  const [name, setName] = useState('')
  const [avatar, setAvatar] = useState<Photo | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const preview = useBlobUrl(avatar)

  const pick = async (f?: File) => {
    if (!f) return
    try {
      setAvatar(await compressPhoto(f, AVATAR_SIDE, true))
    } catch (e) {
      await alertDialog('Не удалось выполнить', (e as Error).message)
    }
  }
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const wrong = step === 1 ? (emailProblem(email) ?? passwordProblem(password)) : usernameProblem(username)
    setError(wrong)
    if (wrong) return
    if (step === 1) return setStep(2)
    setBusy(true)
    try {
      await register({ email, password, username, name, avatar }) // the screen changes by itself
    } catch (e) {
      const err = toCloudError(e)
      setError(err.kind === 'offline' ? `${err.message}. Повторите попытку. Если появится сообщение, что имя пользователя занято, заявка уже получена: откройте «Вход».` : err.message)
      setBusy(false)
    }
  }

  return (
    <Card>
      <form noValidate className="space-y-3" onSubmit={submit}>
        {step === 1 ? (
          <>
            <Field label="Почта"><EmailInput value={email} onChange={setEmail} /></Field>
            <Field label="Пароль (не менее 8 знаков)"><PasswordInput fresh value={password} onChange={setPassword} /></Field>
            <p className="text-sm text-muted">Почту видит только владелец приложения. Запишите пароль: восстановить его в приложении невозможно.</p>
          </>
        ) : (
          <>
            <div className="flex justify-center py-1">
              <button type="button" className="relative rounded-full" aria-label="Выбрать фото профиля" onClick={() => file.current?.click()}>
                {preview ? <img src={preview} alt="" className="h-24 w-24 rounded-full object-cover" /> : <span className="flex h-24 w-24 items-center justify-center rounded-full bg-card2 text-muted"><UserIcon size={40} /></span>}
                <span className="absolute -right-1 -bottom-1 flex h-11 w-11 items-center justify-center rounded-full bg-accent text-on-accent shadow-soft"><CameraIcon size={22} /></span>
              </button>
              <input ref={file} type="file" accept="image/*" className="hidden" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = '' }} />
            </div>
            <Field label="Имя пользователя (латиницей)"><input className={inputCls} value={username} maxLength={20} autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off" placeholder="например, ivan_lift" onChange={(e) => setUsername(e.target.value.trim())} /></Field>
            <Field label="Имя (необязательно)"><input className={inputCls} value={name} maxLength={40} autoComplete="name" onChange={(e) => setName(e.target.value)} /></Field>
          </>
        )}
        <Problem text={error} />
        <div className="flex gap-2">
          {step === 2 && <Button type="button" className="min-h-14" disabled={busy} onClick={() => { setStep(1); setError(null) }}>Назад</Button>}
          <Button type="submit" variant="primary" className="min-h-14 flex-1 text-lg" disabled={busy}>{step === 1 ? 'Продолжить' : busy ? 'Отправка…' : 'Отправить заявку'}</Button>
        </div>
      </form>
    </Card>
  )
}
