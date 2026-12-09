import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { updateSettings, useSettings } from '../db/settings'
import { exportCSV, exportJSON, importJSON } from '../db/backup'
import { clearDemoData, hasDemoData } from '../db/seed'
import { Button, Card, Field, Header, NumField, Page, Segmented, Toggle, inputCls } from '../components/ui'
import { fmtDate } from '../lib/dates'
import { go } from '../router'

const MODELS = {
  gemini: ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3-flash-preview'],
  openrouter: ['openrouter/free'],
}

export function SettingsScreen() {
  const s = useSettings()
  const demo = useLiveQuery(hasDemoData, [], false)
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const [showKey, setShowKey] = useState(false)
  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted)
  }, [])

  const restore = (file?: File) => {
    if (!file) return
    if (!confirm('Восстановление ЗАМЕНИТ все текущие данные данными из файла. Продолжить?')) return
    file.text().then(importJSON).then(() => alert('Данные восстановлены'), (e) => alert(`Не получилось: ${e.message}`))
  }

  return (
    <>
      <Header title="Настройки" />
      <Page>
        <h2 className="px-1 pt-1 font-bold">Тренировка</h2>
        <Card className="space-y-1">
          <Toggle label="Таймер отдыха" checked={s.restTimerEnabled} onChange={(v) => updateSettings({ restTimerEnabled: v })} />
          <Toggle label="Звук в конце отдыха" checked={s.timerSound} onChange={(v) => updateSettings({ timerSound: v })} />
          <p className="pt-2 text-sm text-muted">Что подставлять в подходы при старте</p>
          <Segmented value={s.prefill} onChange={(v) => updateSettings({ prefill: v })} options={[['suggested', 'Подсказку прогрессии'], ['last', 'Прошлый раз']]} />
        </Card>

        <h2 className="px-1 pt-2 font-bold">Калькулятор блинов</h2>
        <Card className="space-y-3">
          <Field label="Вес грифа, кг">
            <NumField value={s.barWeight} onChange={(v) => updateSettings({ barWeight: v ?? 20 })} />
          </Field>
          <Field label="Блины в зале, кг (через запятую)">
            <PlatesInput plates={s.plates} />
          </Field>
        </Card>

        <h2 className="px-1 pt-2 font-bold">Данные</h2>
        <Card className="space-y-2">
          <p className="text-sm text-muted">
            Последний бэкап: {s.lastBackupAt ? fmtDate(s.lastBackupAt) : 'не было'}. Хранилище{' '}
            {persisted === null ? '…' : persisted ? 'защищено от автоочистки' : 'может быть очищено браузером, делай бэкапы'}.
          </p>
          <Button variant="primary" className="w-full" onClick={exportJSON}>Скачать бэкап (JSON)</Button>
          <label className="flex min-h-12 w-full cursor-pointer items-center justify-center rounded-xl bg-card2 active:bg-line">
            Восстановить из бэкапа
            <input type="file" accept=".json,application/json" className="hidden" onChange={(e) => restore(e.target.files?.[0])} />
          </label>
          <Button className="w-full" onClick={exportCSV}>Экспорт подходов (CSV)</Button>
          <Button className="w-full" onClick={() => go('/import')}>Импорт из Hevy / CSV</Button>
          {demo && <Button className="w-full" onClick={() => confirm('Удалить демо-программу и демо-историю?') && clearDemoData()}>Очистить демо-данные</Button>}
        </Card>

        <h2 className="px-1 pt-2 font-bold">ИИ-тренер</h2>
        <Card className="space-y-3">
          <Segmented
            value={s.ai.provider}
            onChange={(provider) => updateSettings({ ai: { ...s.ai, provider, model: MODELS[provider][0] } })}
            options={[['gemini', 'Google Gemini'], ['openrouter', 'OpenRouter']]}
          />
          <Field label="API-ключ (хранится только на этом устройстве)">
            <div className="flex gap-2">
              <input
                className={inputCls}
                type={showKey ? 'text' : 'password'}
                value={s.ai.apiKey}
                autoComplete="off"
                onChange={(e) => updateSettings({ ai: { ...s.ai, apiKey: e.target.value } })}
                placeholder={s.ai.provider === 'gemini' ? 'AIza…' : 'sk-or-…'}
              />
              <Button onClick={() => setShowKey(!showKey)}>{showKey ? '🙈' : '👁'}</Button>
            </div>
          </Field>
          <Field label="Модель">
            <input className={inputCls} list="models" value={s.ai.model} onChange={(e) => updateSettings({ ai: { ...s.ai, model: e.target.value } })} />
            <datalist id="models">{MODELS[s.ai.provider].map((m) => <option key={m} value={m} />)}</datalist>
          </Field>
          <p className="text-sm text-muted">
            {s.ai.provider === 'gemini'
              ? 'Ключ бесплатно: aistudio.google.com → Get API key. Если модель перестала работать, возьми актуальное имя flash-lite модели там же.'
              : 'Ключ: openrouter.ai → Keys. Модель openrouter/free сама выбирает бесплатную модель.'}
          </p>
        </Card>
        <p className="px-1 pt-2 text-center text-xs text-muted">Зал · все данные только на этом устройстве</p>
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
