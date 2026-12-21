import { pad2 } from './dates'

/** ms -> value for <input type="datetime-local"> in local time */
export const toInputValue = (ts: number) => {
  const d = new Date(ts)
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

/** value of <input type="datetime-local"> -> ms (local time), NaN if empty */
export const fromInputValue = (v: string) => (v ? new Date(v).getTime() : NaN)
