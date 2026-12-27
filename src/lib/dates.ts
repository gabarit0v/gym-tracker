export const pad2 = (n: number) => String(n).padStart(2, '0')

/** Local date as YYYY-MM-DD */
export const dayKey = (ts: number | Date) => {
  const d = new Date(ts)
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

/** Monday 00:00 of the week containing ts (local time) */
export const weekStart = (ts: number) => {
  const d = new Date(ts)
  d.setHours(0, 0, 0, 0)
  const dow = (d.getDay() + 6) % 7
  d.setDate(d.getDate() - dow)
  return d.getTime()
}

// made once: toLocaleDateString builds a new formatter every time, which is slow in long lists and charts
const formatter = (o: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat('ru-RU', o)
  return (ts: number) => f.format(ts)
}
export const fmtDate = formatter({ day: 'numeric', month: 'short', year: 'numeric' })
export const fmtShort = formatter({ day: 'numeric', month: 'short' })
/** "дек." */
export const fmtMonth = formatter({ month: 'short' })
export const fmtMonthYear = formatter({ month: 'short', year: '2-digit' })
export const fmtMonthLong = formatter({ month: 'long', year: 'numeric' })

export const fmtDuration = (ms: number) => {
  const m = Math.round(ms / 60000)
  return m >= 60 ? `${Math.floor(m / 60)} ч ${m % 60} мин` : `${m} мин`
}

export const DAY = 86400000

/** "только что", "5 мин", "3 ч", "вчера", then a date */
export const fmtAgo = (ts: number, now = Date.now()) => {
  const min = Math.floor((now - ts) / 60000)
  if (min < 1) return 'только что'
  if (min < 60) return `${min} мин`
  if (dayKey(ts) === dayKey(now)) return `${Math.floor(min / 60)} ч`
  const y = new Date(now)
  y.setDate(y.getDate() - 1)
  return dayKey(ts) === dayKey(y) ? 'вчера' : fmtShort(ts)
}
