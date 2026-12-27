import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { useSettings } from '../db/settings'
import { AiError, applyActions, buildContext, callModel, describeAction, parseAnswer, type ChatMessage } from '../lib/ai'
import { Button, Card, Header } from '../components/ui'
import { alertDialog, confirmDialog } from '../components/dialog'
import { NextIcon, SendIcon, SparkIcon } from '../components/icons'
import { go } from '../router'

const QUICK = ['Какая тренировка рекомендуется сегодня?', 'Почему нет прогресса в жиме лёжа?', 'Предложите изменения в моей программе', 'Как распределён объём по группам мышц?']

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
    if (msgs.length) bottom.current?.scrollIntoView({ behavior: 'smooth' })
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
    void alertDialog(problems.length ? 'Применено частично' : 'Программа обновлена', problems.join('\n') || undefined)
  }

  return (
    <>
      <Header
        title="ИИ-тренер"
        backBtn
        right={msgs.length > 0 && <Button variant="ghost" onClick={async () => { if (await confirmDialog('Очистить переписку?', { ok: 'Очистить', danger: true })) setMsgs([]) }}>Очистить</Button>}
      />
      <div className="stagger page-bottom mx-auto max-w-xl space-y-3 px-3 pt-1">
        {settings.ai.provider !== 'cloud' && !settings.ai.apiKey && (
          <Card className="ring-1 ring-warn/50">
            <p className="mb-2 text-sm">Для работы чата требуется бесплатный API-ключ Google Gemini или OpenRouter. Ключ хранится только на этом телефоне.</p>
            <Button className="w-full" onClick={() => go('/settings')}>Открыть настройки</Button>
          </Card>
        )}
        {!msgs.length && (
          <div className="space-y-2">
            <div className="mx-auto mt-2 flex h-16 w-16 items-center justify-center rounded-full bg-accent/12 text-accent"><SparkIcon size={32} /></div>
            <p className="px-2 pb-2 text-center text-sm text-muted">ИИ анализирует ваши программы, тренировки за 8 недель, рекорды и вес тела. Изменения в программе вступают в силу только после вашего подтверждения.</p>
            {QUICK.map((q) => (
              <button key={q} className="tap-soft flex min-h-14 w-full items-center justify-between gap-2 rounded-2xl bg-card px-4 text-left font-medium shadow-soft" onClick={() => send(q)}>{q}<NextIcon size={18} className="shrink-0 text-muted" /></button>
            ))}
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={`rise flex ${m.role === 'user' ? 'justify-end' : ''}`}>
            <div className={`max-w-[88%] whitespace-pre-wrap rounded-3xl px-4 py-3 ${m.role === 'user' ? 'rounded-br-lg bg-accent text-on-accent' : 'rounded-bl-lg bg-card shadow-soft'}`}>
              {m.text}
              {m.actions && (
                <div className="mt-3 space-y-1 rounded-2xl bg-card2 p-3 text-sm">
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
        {busy && (
          <div className="rise flex w-fit items-center gap-1.5 rounded-3xl rounded-bl-lg bg-card px-5 py-4 shadow-soft" role="status">
            <span className="sr-only">Подготовка ответа</span>
            {[0, 1, 2].map((i) => <span key={i} className="dot h-2 w-2 rounded-full bg-muted" style={{ animationDelay: `${i * 140}ms` }} />)}
          </div>
        )}
        {error && (
          <Card className="ring-1 ring-danger/60">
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
          className="flex items-center gap-2 rounded-full border border-line bg-card p-1.5 shadow-float"
          onSubmit={(e) => {
            e.preventDefault()
            void send(input)
          }}
        >
          <input className="h-12 min-w-0 flex-1 bg-transparent px-4 outline-none" placeholder="Ваш вопрос…" value={input} onChange={(e) => setInput(e.target.value)} />
          <button aria-label="Отправить" disabled={busy || !input.trim()} className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-accent text-on-accent disabled:opacity-40"><SendIcon /></button>
        </form>
      </div>
    </>
  )
}
