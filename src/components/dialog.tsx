import { useEffect, useState } from 'react'
import { Button, Sheet, inputCls } from './ui'

// Replaces the browser's confirm / alert / prompt, which show the site address and do not follow the theme.
interface Request {
  id: number
  title: string
  text?: string
  ok: string
  danger?: boolean
  cancel?: string
  input?: string
  done: (v: string | null) => void
}

let nextId = 0
let show: ((r: Request) => void) | null = null
const ask = (r: Omit<Request, 'done' | 'id'>) => new Promise<string | null>((done) => (show ? show({ ...r, id: nextId++, done }) : done(null)))

export const confirmDialog = async (title: string, o: { ok: string; text?: string; danger?: boolean }) => (await ask({ ...o, title, cancel: 'Отмена' })) !== null
export const alertDialog = async (title: string, text?: string) => void (await ask({ title, text, ok: 'Понятно' }))
/** Returns null when cancelled, same as window.prompt */
export const promptDialog = (title: string, value: string) => ask({ title, ok: 'Готово', cancel: 'Отмена', input: value })

export function DialogHost() {
  const [queue, setQueue] = useState<Request[]>([])
  useEffect(() => {
    show = (r) => setQueue((q) => [...q, r])
    return () => {
      show = null
    }
  }, [])
  const r = queue[0]
  if (!r) return null
  return <Dialog key={r.id} r={r} onDone={(v) => { setQueue((q) => q.slice(1)); r.done(v) }} />
}

function Dialog({ r, onDone }: { r: Request; onDone: (v: string | null) => void }) {
  const [value, setValue] = useState(r.input ?? '')
  return (
    <Sheet open onClose={() => onDone(null)} title={r.title}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault()
          onDone(value)
        }}
      >
        {r.text && <p className="whitespace-pre-wrap text-muted">{r.text}</p>}
        {r.input !== undefined && <input autoFocus className={inputCls} value={value} onFocus={(e) => e.target.select()} onChange={(e) => setValue(e.target.value)} />}
        <Button type="submit" variant={r.danger ? 'danger' : 'primary'} className="w-full">{r.ok}</Button>
        {r.cancel && <Button type="button" className="w-full" onClick={() => onDone(null)}>{r.cancel}</Button>}
      </form>
    </Sheet>
  )
}
