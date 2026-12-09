import { useMemo, useState } from 'react'
import { parseCSV } from '../lib/csv'
import { buildImport, detectPreset, IMPORT_FIELDS, type ImportField, type Mapping } from '../lib/importer'
import { saveImport } from '../db/backup'
import { Button, Card, Field, Header, Page, Toggle, inputCls } from '../components/ui'
import { go } from '../router'

const REQUIRED: ImportField[] = ['date', 'exercise', 'reps']

export function ImportScreen() {
  const [rows, setRows] = useState<string[][] | null>(null)
  const [mapping, setMapping] = useState<Mapping>({})
  const [preset, setPreset] = useState<string | null>(null)
  const [lbs, setLbs] = useState(false)
  const [busy, setBusy] = useState(false)
  const headers = rows?.[0] ?? []
  const preview = useMemo(() => (rows && REQUIRED.every((f) => mapping[f]) ? buildImport(rows, mapping, lbs) : null), [rows, mapping, lbs])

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
            <b>Hevy:</b> Profile → ⚙ Settings → Export &amp; Import Data → Export Workouts. Получишь CSV, выбери его ниже.
          </p>
          <p className="text-muted">Подойдёт и любой другой CSV: просто укажи, какая колонка что значит. Повторный импорт того же файла дубли не создаст.</p>
        </Card>
        <label className="flex min-h-12 w-full cursor-pointer items-center justify-center rounded-xl bg-accent font-semibold text-black">
          Выбрать CSV-файл
          <input type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => load(e.target.files?.[0])} />
        </label>
        {rows && (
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
            </Card>
            {preview && (
              <Card className="space-y-2">
                <p>
                  Тренировок: <b>{preview.sessions.length}</b>, упражнений: <b>{preview.exerciseNames.length}</b>
                  {preview.skippedRows > 0 && <span className="text-muted">, пропущено строк: {preview.skippedRows}</span>}
                </p>
                <p className="text-sm text-muted">Новые упражнения попадут в группу «Другое», группу мышц потом можно поменять в разделе «Упражнения».</p>
                <Button
                  variant="primary"
                  className="w-full"
                  disabled={busy || !preview.sessions.length}
                  onClick={async () => {
                    setBusy(true)
                    const n = await saveImport(preview)
                    setBusy(false)
                    alert(`Импортировано тренировок: ${n}`)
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
