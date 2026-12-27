import { SUPABASE_ANON_KEY, SUPABASE_URL } from './config'
import { CloudError, toCloudError } from './errors'

// The texts live here, not only on the server: rewording them must not require deploying the functions again
const TEXT: Record<string, string> = {
  'register.invalid': 'Проверьте почту, имя пользователя и пароль',
  'register.taken': 'Это имя пользователя уже занято, выберите другое',
  'register.limit': 'Слишком много попыток. Повторите попытку через час',
  'register.full': 'Слишком много заявок ожидают рассмотрения. Повторите попытку позже',
  'register.password': 'Пароль слишком простой, выберите другой',
  'register.server': 'Не удалось отправить заявку. Повторите попытку позже',
  'admin.gone': 'Заявка уже обработана',
  'admin.forbidden': 'Действие доступно только владельцу',
  'admin.server': 'Сервер не смог выполнить действие. Повторите попытку',
}

/** Calls an Edge Function. Its own messages are written for people, everything else becomes a plain explanation. */
export async function callFunction<T>(name: string, body: unknown, token?: string): Promise<T> {
  if (navigator.onLine === false) throw new CloudError('offline', 'Нет подключения к интернету')
  let res: Response
  try {
    res = await fetch(`${SUPABASE_URL}/functions/v1/${name}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(25000),
    })
  } catch (e) {
    throw toCloudError(e)
  }
  const data = (await res.json().catch(() => ({}))) as { error?: unknown; message?: unknown }
  if (res.ok) return data as T
  if (res.status === 404) throw new CloudError('setup', 'Этот раздел ещё не настроен на сервере')
  if (typeof data.error === 'string' && typeof data.message === 'string')
    throw new CloudError(data.error === 'login' ? 'login' : data.error === 'taken' ? 'taken' : 'refused', TEXT[`${name}.${data.error}`] ?? data.message)
  // refused before the function started: without a login it means that "Verify JWT" was left on
  if (res.status === 401) throw token ? new CloudError('login', 'Требуется повторный вход') : new CloudError('setup', 'Этот раздел ещё не настроен на сервере')
  throw new CloudError('offline', 'Сервер временно не отвечает')
}
