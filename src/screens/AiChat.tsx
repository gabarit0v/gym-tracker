import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { useSettings } from '../db/settings'
import { AiError, applyActions, buildContext, callModel, describeAction, parseAnswer, type ChatMessage } from '../lib/ai'
import { Button, Card, Header } from '../components/ui'
import { go } from '../router'

const QUICK = ['Что мне сегодня делать?', 'Почему я стою в жиме лёжа?', 'Подкорректируй мою программу', 'Как у меня с объёмом по группам мышц?']

export function AiChat() {
  const settings = useSettings()
  const stored = useLiveQuery(() => db.kv.get('chat'), [])
  const [msgs, setMsgs] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<AiError | null>(null)
  const bottom = useRef<HTMLDivElement>(null)
  const loaded = useRef(false)

  useEffect(() => {
    if (stored !== undefined && !loaded.current) {
      loaded.current = true
      setMsgs((stored?.value as ChatMessage[]) ?? [])
    }
  }, [stored])
  useEffect(() => {
    if (loaded.current) void db.kv.put({ key: 'chat', value: msgs })
    bottom.current?.scrollIntoView({ behavior: 'smooth' })
  }, [msgs, busy])

  const send = async (text: string) => {
    if (!text.trim() || busy) return
    setError(null)
    const next = [...msgs, { role: 'user' as const, text: text.trim() }]
    setMsgs(next)
    setInput('')
    setBusy(true)
    try {
      const raw = await callModel(settings.ai, next, await buildContext())
      const { text: answer, actions } = parseAnswer(raw)
      setMsgs((m) => [...m, { role: 'assistant', text: answer, actions }])
    } catch (e) {
      setError(e instanceof AiError ? e : new AiError('other', String(e)))
    } finally {
      setBusy(false)
    }
  }

  const apply = async (i: number) => {
    const m = msgs[i]
    if (!m.actions) return
    const problems = await applyActions(m.actions)
    setMsgs((all) => all.map((x, k) => (k === i ? { ...x, applied: true } : x)))
    alert(problems.length ? `Применено частично:\n${problems.join('\n')}` : 'Программа обновлена')
  }

  return (
    <>
      <Header
        title="ИИ-тренер"
        right={msgs.length > 0 && <Button variant="ghost" onClick={() => confirm('Очистить переписку?') && setMsgs([])}>Очистить</Button>}
      />
      <div className="mx-auto max-w-xl space-y-3 px-3 pb-44 pt-2">
        {!settings.ai.apiKey && (
          <Card className="ring-1 ring-yellow-500/50">
            <p className="mb-2 text-sm">Для чата нужен бесплатный API-ключ Google Gemini или OpenRouter. Ключ хранится только на этом телефоне.</p>
            <Button className="w-full" onClick={() => go('/settings')}>Открыть настройки</Button>
          </Card>
        )}
        {!msgs.length && (
          <div className="space-y-2">
            <p className="px-1 text-sm text-muted">ИИ видит твои программы, тренировки за 8 недель, рекорды и вес тела. Изменения в программе применятся только по кнопке.</p>
            {QUICK.map((q) => (
              <Button key={q} className="w-full text-left" onClick={() => send(q)}>{q}</Button>
            ))}
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : ''}`}>
            <div className={`max-w-[88%] whitespace-pre-wrap rounded-2xl px-4 py-3 ${m.role === 'user' ? 'bg-accent/90 text-black' : 'bg-card'}`}>
              {m.text}
              {m.actions && (
                <div className="mt-3 space-y-1 rounded-xl bg-card2 p-3 text-sm">
                  <p className="font-semibold">Предлагаемые изменения:</p>
                  {m.actions.map((a, k) => <p key={k}>• {describeAction(a)}</p>)}
                  <Button variant={m.applied ? 'secondary' : 'primary'} disabled={m.applied} className="mt-2 w-full" onClick={() => apply(i)}>
                    {m.applied ? 'Применено' : 'Применить'}
                  </Button>
                </div>
              )}
            </div>
          </div>
        ))}
        {busy && <p className="px-1 text-muted">Думаю…</p>}
        {error && (
          <Card className="ring-1 ring-red-500/60">
            <p className="text-sm">{error.message}</p>
            {(error.kind === 'nokey' || error.kind === 'auth') && <Button className="mt-2 w-full" onClick={() => go('/settings')}>В настройки</Button>}
            {(error.kind === 'rate' || error.kind === 'network' || error.kind === 'other') && msgs.at(-1)?.role === 'user' && (
              <Button
                className="mt-2 w-full"
                onClick={() => {
                  const last = msgs[msgs.length - 1]
                  setMsgs((m) => m.slice(0, -1))
                  void send(last.text)
                }}
              >
                Повторить
              </Button>
            )}
          </Card>
        )}
        <div ref={bottom} />
      </div>
      <div className="bottom-safe fixed inset-x-0 z-30 mx-auto max-w-xl px-3">
        <form
          className="flex gap-2 rounded-2xl bg-card2 p-2 ring-1 ring-line"
          onSubmit={(e) => {
            e.preventDefault()
            void send(input)
          }}
        >
          <input className="h-12 flex-1 rounded-xl bg-card px-3 outline-none" placeholder="Спроси тренера…" value={input} onChange={(e) => setInput(e.target.value)} />
          <Button variant="primary" disabled={busy || !input.trim()}>➤</Button>
        </form>
      </div>
    </>
  )
}
