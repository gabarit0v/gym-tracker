import { useMemo, useState } from 'react'
import { parseCSV } from '../lib/csv'
import { buildBodyImport, buildImport, detectPreset, IMPORT_FIELDS, isBodyCSV, type ImportField, type Mapping } from '../lib/importer'
import { saveBodyImport, saveImport } from '../db/backup'
import { Button, Card, Field, Header, Page, Toggle, inputCls } from '../components/ui'
import { alertDialog } from '../components/dialog'
import { go } from '../router'

const REQUIRED: ImportField[] = ['date', 'exercise', 'reps']

export function ImportScreen() {
  const [rows, setRows] = useState<string[][] | null>(null)
  const [mapping, setMapping] = useState<Mapping>({})
  const [preset, setPreset] = useState<string | null>(null)
  const [lbs, setLbs] = useState(false)
  const [autoWarmup, setAutoWarmup] = useState(true)
  const [busy, setBusy] = useState(false)
  const headers = rows?.[0] ?? []
  const isBody = isBodyCSV(headers)
  const body = useMemo(() => (rows && isBody ? buildBodyImport(rows) : []), [rows, isBody])
  const preview = useMemo(() => (rows && !isBody && REQUIRED.every((f) => mapping[f]) ? buildImport(rows, mapping, lbs, autoWarmup) : null), [rows, isBody, mapping, lbs, autoWarmup])

  const load = async (file?: File) => {
    if (!file) return
    const r = parseCSV(await file.text())
    setRows(r)
    const d = detectPreset(r[0] ?? [])
    setPreset(d?.preset.name ?? null)
    setMapping(d?.mapping ?? {})
    setLbs(d?.mapping.weight === 'weight_lbs')
  }

  return (
    <>
      <Header title="Импорт" backBtn />
      <Page>
        <Card className="space-y-2 text-sm">
          <p>
            <b>Hevy:</b> Profile → Settings → Export &amp; Import Data → Export Workouts. Получишь CSV, выбери его ниже.
          </p>
          <p className="text-muted">Подойдёт и любой другой CSV: просто укажи, какая колонка что значит. Повторный импорт того же файла дубли не создаст.</p>
        </Card>
        <label className="tap flex min-h-14 w-full cursor-pointer items-center justify-center rounded-2xl bg-accent text-lg font-semibold text-on-accent shadow-soft">
          Выбрать CSV-файл
          <input type="file" className="hidden" onChange={(e) => load(e.target.files?.[0])} />
        </label>
        {rows && isBody && (
          <Card className="space-y-2">
            <p>Это файл замеров тела: записей <b>{body.length}</b>.</p>
            <Button
              variant="primary"
              className="w-full"
              disabled={busy || !body.length}
              onClick={async () => {
                setBusy(true)
                const n = await saveBodyImport(body)
                setBusy(false)
                void alertDialog('Готово', `Добавлено записей: ${n}`)
                go('/stats')
              }}
            >
              Импортировать замеры
            </Button>
          </Card>
        )}
        {rows && !isBody && (
          <>
            <Card className="space-y-3">
              <p className="text-sm text-muted">{preset ? `Формат распознан: ${preset}` : 'Формат не распознан, сопоставь колонки вручную'} · строк: {rows.length - 1}</p>
              {(Object.keys(IMPORT_FIELDS) as ImportField[]).map((f) => (
                <Field key={f} label={IMPORT_FIELDS[f] + (REQUIRED.includes(f) ? ' *' : '')}>
                  <select className={inputCls} value={mapping[f] ?? ''} onChange={(e) => setMapping({ ...mapping, [f]: e.target.value || undefined })}>
                    <option value="">— нет —</option>
                    {headers.map((h) => <option key={h} value={h}>{h}</option>)}
                  </select>
                </Field>
              ))}
              <Toggle label="Вес в фунтах (перевести в кг)" checked={lbs} onChange={setLbs} />
              <Toggle label="Разминку определить автоматически" checked={autoWarmup} onChange={setAutoWarmup} />
              <p className="text-xs text-muted">Если ты вносил разминочные подходы как обычные: первые подходы с весом не больше 80% от рабочего пометятся как разминка и не будут портить подсказки прогрессии.</p>
            </Card>
            {preview && (
              <Card className="space-y-2">
                <p>
                  Тренировок: <b>{preview.sessions.length}</b>, упражнений: <b>{preview.exerciseNames.length}</b>
                  {preview.skippedRows > 0 && <span className="text-muted">, пропущено строк: {preview.skippedRows}</span>}
                </p>
                <p className="text-sm text-muted">Для новых упражнений группа мышц, снаряд и диапазон повторов угадываются по названию и истории. Проверь их потом в разделе «Упражнения».</p>
                <Button
                  variant="primary"
                  className="w-full"
                  disabled={busy || !preview.sessions.length}
                  onClick={async () => {
                    setBusy(true)
                    const n = await saveImport(preview)
                    setBusy(false)
                    void alertDialog('Готово', `Импортировано тренировок: ${n}`)
                    go('/stats')
                  }}
                >
                  Импортировать
                </Button>
              </Card>
            )}
          </>
        )}
      </Page>
    </>
  )
}
