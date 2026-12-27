import { SUPABASE_ANON_KEY, SUPABASE_URL } from './config'
import { CloudError, toCloudError } from './errors'

/** Calls an Edge Function. Its own messages are written for people, everything else becomes a plain explanation. */
export async function callFunction<T>(name: string, body: unknown, token?: string): Promise<T> {
  if (navigator.onLine === false) throw new CloudError('offline', 'Нет сети')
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
    throw new CloudError(data.error === 'login' ? 'login' : data.error === 'taken' ? 'taken' : 'refused', data.message)
  // refused before the function started: without a login it means that "Verify JWT" was left on
  if (res.status === 401) throw token ? new CloudError('login', 'Нужно войти заново') : new CloudError('setup', 'Этот раздел ещё не настроен на сервере')
  throw new CloudError('offline', 'Сервер сейчас не отвечает')
}
