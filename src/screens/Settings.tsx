import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { updateSettings, useSettings } from '../db/settings'
import { exportCSV, exportJSON, importJSON } from '../db/backup'
import { aiReady } from '../lib/ai'
import { clearDemoData, hasDemoData } from '../db/seed'
import { Button, Card, CountBadge, Field, Header, IconButton, NumField, Page, SectionTitle, Segmented, Toggle, inputCls } from '../components/ui'
import { ShareTrainingToggle } from '../components/social/ShareTraining'
import { CloudBackupBlock } from '../components/CloudBackup'
import { AppearanceCard } from '../components/AppearanceCard'
import { alertDialog, confirmDialog } from '../components/dialog'
import { EyeIcon, EyeOffIcon, NextIcon } from '../components/icons'
import { fmtDate } from '../lib/dates'
import { go } from '../router'
import { cloudEnabled } from '../cloud/config'
import { accessOf, runSync, signOut, useCloud } from '../cloud/cloud'
import { useWaiting } from '../cloud/admin'
import { Waiting } from '../components/social/states'
import { canShareExercises, markAllForPublishing } from '../cloud/sync'

const MODELS: Record<'gemini' | 'openrouter', string[]> = {
  gemini: ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3-flash-preview'],
  openrouter: ['openrouter/free'],
}

export function SettingsScreen() {
  const s = useSettings()
  const cloud = useCloud()
  const demo = useLiveQuery(hasDemoData, [], false)
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const [showKey, setShowKey] = useState(false)
  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted)
  }, [])

  const restore = async (file?: File) => {
    if (!file) return
    if (!(await confirmDialog('Восстановить данные из копии?', { text: 'Все текущие данные будут заменены данными из файла.', ok: 'Заменить', danger: true }))) return
    file.text().then(importJSON).then(() => alertDialog('Данные восстановлены'), (e) => alertDialog('Не удалось выполнить', e.message))
  }

  return (
    <>
      <Header title="Настройки" backBtn />
      <Page>
        <SectionTitle>Оформление</SectionTitle>
        <AppearanceCard />

        <SectionTitle>Тренировка</SectionTitle>
        <Card className="space-y-1">
          <Toggle label="Таймер отдыха" checked={s.restTimerEnabled} onChange={(v) => updateSettings({ restTimerEnabled: v })} />
          <Toggle label="Звук в конце отдыха" checked={s.timerSound} onChange={(v) => updateSettings({ timerSound: v })} />
          <p className="pt-2 pb-1 text-sm text-muted">Значения подходов в начале тренировки</p>
          <Segmented value={s.prefill} onChange={(v) => updateSettings({ prefill: v })} options={[['suggested', 'Расчёт прогрессии'], ['last', 'Прошлый раз']]} />
        </Card>

        {cloudEnabled && accessOf(cloud) === 'in' && (
          <>
            <SectionTitle>Лента</SectionTitle>
            <Card className="space-y-2">
              <p className="text-sm text-muted">После завершения тренировки</p>
              <Segmented value={s.publish} onChange={(v) => updateSettings({ publish: v })} options={[['ask', 'Спрашивать'], ['auto', 'Публиковать сразу']]} />
              <p className="text-sm text-muted">{s.publish === 'auto' ? 'Тренировка публикуется автоматически, без фото и личной заметки.' : 'После тренировки приложение предложит добавить фото и опубликовать её.'}</p>
              {cloud.profile && <ShareTrainingToggle profile={cloud.profile} />}
            </Card>
          </>
        )}

        <SectionTitle>Калькулятор блинов</SectionTitle>
        <Card className="space-y-3">
          <Field label="Вес грифа, кг">
            <NumField value={s.barWeight} onChange={(v) => updateSettings({ barWeight: v ?? 20 })} />
          </Field>
          <Field label="Блины в зале, кг (через запятую)">
            <PlatesInput plates={s.plates} />
          </Field>
        </Card>

        {cloudEnabled && accessOf(cloud) === 'in' && <CloudBackupBlock />}

        <SectionTitle>Данные</SectionTitle>
        <Card className="space-y-2">
          <p className="text-sm text-muted">
            Последняя резервная копия: {s.lastBackupAt ? fmtDate(s.lastBackupAt) : 'не создавалась'}. Хранилище{' '}
            {persisted === null ? '…' : persisted ? 'защищено от автоматической очистки' : 'может быть очищено браузером, регулярно сохраняйте копии'}.
          </p>
          <Button variant="primary" className="w-full" onClick={exportJSON}>Скачать резервную копию (JSON)</Button>
          <label className="tap flex min-h-12 w-full cursor-pointer items-center justify-center rounded-2xl bg-card2 font-medium">
            Восстановить из файла
            <input type="file" className="hidden" onChange={(e) => restore(e.target.files?.[0])} />
          </label>
          <Button className="w-full" onClick={exportCSV}>Экспорт подходов (CSV)</Button>
          <Button className="w-full" onClick={() => go('/import')}>Перенос из Hevy и CSV</Button>
          {demo && <Button className="w-full" onClick={async () => { if (await confirmDialog('Удалить демонстрационные данные?', { text: 'Будут удалены программа и история, созданные для примера.', ok: 'Удалить', danger: true })) await clearDemoData() }}>Удалить демонстрационные данные</Button>}
        </Card>

        {cloudEnabled && <CloudBlock />}
        {cloudEnabled && cloud.role === 'owner' && <AdminBlock />}

        <SectionTitle>ИИ-тренер</SectionTitle>
        <Card className="space-y-3">
          <Segmented
            value={s.ai.provider}
            onChange={(provider) => updateSettings({ ai: { ...s.ai, provider, model: provider === 'cloud' ? s.ai.model : MODELS[provider][0] } })}
            options={[
              ...(cloudEnabled && cloud.email && canShareExercises(cloud.role) ? ([['cloud', 'Облако']] as [typeof s.ai.provider, string][]) : []),
              ['gemini', 'Google Gemini'],
              ['openrouter', 'OpenRouter'],
            ]}
          />
          {s.ai.provider === 'cloud' ? (
            <p className="text-sm text-muted">Ключ хранится на сервере, дополнительная настройка не требуется. ИИ получает только данные этого устройства.</p>
          ) : (
            <>
          <Field label="API-ключ (хранится только на этом устройстве)">
            <div className="flex gap-2">
              <input
                className={inputCls}
                type={showKey ? 'text' : 'password'}
                value={s.ai.apiKey}
                autoComplete="off"
                onChange={(e) => updateSettings({ ai: { ...s.ai, apiKey: e.target.value } })}
                placeholder={s.ai.provider === 'gemini' ? 'AQ.… или AIza…' : 'sk-or-…'}
              />
              <IconButton label={showKey ? 'Скрыть ключ' : 'Показать ключ'} className="h-12 w-12 bg-card2 text-muted" onClick={() => setShowKey(!showKey)}>{showKey ? <EyeOffIcon /> : <EyeIcon />}</IconButton>
            </div>
          </Field>
          <Field label="Модель">
            <input className={inputCls} list="models" value={s.ai.model} onChange={(e) => updateSettings({ ai: { ...s.ai, model: e.target.value } })} />
            <datalist id="models">{MODELS[s.ai.provider].map((m) => <option key={m} value={m} />)}</datalist>
          </Field>
          <p className="text-sm text-muted">
            {s.ai.provider === 'gemini'
              ? 'Бесплатный ключ: aistudio.google.com → Get API key. Если модель перестала работать, укажите актуальное название модели flash-lite с того же сайта.'
              : 'Ключ: openrouter.ai → Keys. Модель openrouter/free сама выбирает бесплатную модель.'}
          </p>
            </>
          )}
          <Toggle label="Советы ИИ во время тренировки" checked={s.aiTips !== false} onChange={(aiTips) => updateSettings({ aiTips })} />
          <p className="text-sm text-muted">
            {aiReady(s.ai, cloud.role)
              ? 'В начале тренировки ИИ получает её план, последние результаты и заметки к упражнениям и пишет короткие советы. Веса и повторы рассчитывает само приложение.'
              : 'Станут доступны после подключения ИИ выше. До этого показывается расчёт прогрессии.'}
          </p>
        </Card>
        <p className="px-1 pt-2 text-center text-xs text-muted">Hevy Pro · данные хранятся на этом устройстве</p>
      </Page>
    </>
  )
}

function PlatesInput({ plates }: { plates: number[] }) {
  const [raw, setRaw] = useState(plates.join(', '))
  return (
    <input
      className={inputCls}
      inputMode="decimal"
      value={raw}
      onChange={(e) => setRaw(e.target.value)}
      onBlur={() => {
        const list = raw.split(/[;\s]+|,\s+/).map((x) => parseFloat(x.replace(',', '.'))).filter((x) => x > 0)
        if (list.length) updateSettings({ plates: [...new Set(list)].sort((a, b) => b - a) })
        setRaw((list.length ? list : plates).join(', '))
      }}
    />
  )
}

const ROLE_LABEL = { owner: 'владелец', admin: 'администратор', member: 'участник' } as const

function CloudBlock() {
  const cloud = useCloud()
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  const run = async (f: () => Promise<string | void>) => {
    setBusy(true)
    setMsg(null)
    try {
      setMsg((await f()) ?? null)
    } catch (e) {
      setMsg(`Ошибка: ${(e as Error).message}`)
    } finally {
      setBusy(false)
    }
  }
  const sync = async () => {
    const r = await runSync()
    return `Готово: новых упражнений ${r.added}, связано ${r.linked}, отправлено ${r.pushed}.`
  }

  return (
    <>
      <SectionTitle>Аккаунт</SectionTitle>
      <Card className="space-y-3">
        {accessOf(cloud) === 'in' ? (
          <>
            <p className="text-sm">
              Вход выполнен: <b>{cloud.email}</b> ({cloud.role ? ROLE_LABEL[cloud.role] : '—'})
            </p>
            <p className="text-sm text-muted">
              Общая библиотека упражнений{canShareExercises(cloud.role) ? '. Созданные вами упражнения доступны всем участникам' : ' загружается автоматически, ваши упражнения остаются только у вас'}. История и программы хранятся на этом устройстве, в ленту попадает только то, что вы публикуете.
              {cloud.lastSyncAt ? ` Последняя синхронизация: ${fmtDate(cloud.lastSyncAt)}.` : ''}
            </p>
            <Button variant="primary" className="w-full" disabled={busy} onClick={() => run(sync)}>Синхронизировать</Button>
            {canShareExercises(cloud.role) && <Button
              className="w-full"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const n = await markAllForPublishing()
                  if (!n) return 'Все ваши упражнения уже в общей библиотеке.'
                  const r = await runSync()
                  return `Отправлено в общую библиотеку: ${r.pushed}.`
                })
              }
            >
              Отправить мои упражнения в общую библиотеку
            </Button>}
            <Button className="w-full" disabled={busy} onClick={() => run(async () => void (await signOut()))}>Выйти</Button>
          </>
        ) : cloud.email ? (
          <Waiting />
        ) : (
          <>
            <p className="text-sm text-muted">Аккаунт необходим для ленты, подписок, общей библиотеки упражнений и резервной копии в облаке. Новые аккаунты одобряет владелец.</p>
            <Button variant="primary" className="w-full" onClick={() => go('/login')}>Вход и регистрация</Button>
          </>
        )}
        {msg && <p className="text-sm">{msg}</p>}
      </Card>
    </>
  )
}

function AdminBlock() {
  const n = useWaiting()
  return (
    <>
      <SectionTitle>Администрирование</SectionTitle>
      <Card onClick={() => go('/admin')} className="flex min-h-14 items-center gap-3">
        <span className="flex-1 font-semibold">Заявки и участники</span>
        <CountBadge n={n} label="заявок" />
        <NextIcon size={20} className="shrink-0 text-muted" />
      </Card>
    </>
  )
}
