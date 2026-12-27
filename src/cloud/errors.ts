export type CloudProblem =
  | 'offline' // no network or the server is asleep: worth trying later
  | 'setup' // social.sql has not been run on the server yet
  | 'refused' // the server said no: trying again will not help
  | 'login' // the login has expired
  | 'taken' // such a row already exists

export class CloudError extends Error {
  kind: CloudProblem
  constructor(kind: CloudProblem, message: string) {
    super(message)
    this.kind = kind
  }
}

interface RawError {
  message?: string
  code?: string
  status?: number
  statusCode?: string | number
}

/** Turns an error of Supabase (database, files or network) into something the app can act on. */
export function toCloudError(raw: unknown): CloudError {
  if (raw instanceof CloudError) return raw
  const e = (raw ?? {}) as RawError
  const status = Number(e.status ?? e.statusCode) || 0
  const text = e.message ?? ''
  if (e.code === '23503') return new CloudError('refused', 'Сначала создайте профиль') // the row it refers to is missing
  if (e.code === '23514') return new CloudError('refused', 'Сервер не принял эти данные')
  if (e.code === '23505' || status === 409 || /already exists/i.test(text)) return new CloudError('taken', 'Такая запись уже есть')
  if (e.code === 'PGRST204') return new CloudError('refused', 'База данных на сервере устарела. Владельцу необходимо повторно выполнить social.sql') // no such column yet
  if (['42P01', '42883', 'PGRST202', 'PGRST205'].includes(e.code ?? '') || /bucket not found/i.test(text)) return new CloudError('setup', 'Раздел ещё не настроен на сервере')
  // expired login and overload pass by themselves
  if (status >= 500 || status === 408 || status === 429 || status === 401 || e.code === 'PGRST301' || e.code === 'PGRST303') return new CloudError('offline', 'Сервер временно не отвечает')
  if (/fetch|network|load failed|timeout|abort|connection/i.test(text)) return new CloudError('offline', 'Нет подключения к интернету')
  return new CloudError('refused', e.code === '42501' || status === 403 ? 'Нет доступа' : text || 'Неизвестная ошибка')
}
