import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { BODY_FIELDS, BODY_LABELS, type BodyEntry, type BodyField } from '../db/types'
import { Button, Card, Field, NumField, Sheet, inputCls, kg } from '../components/ui'
import { LineSeries } from '../components/charts'
import { dayKey } from '../lib/dates'

const toTs = (d: string) => new Date(d + 'T12:00:00').getTime()

export function BodyScreen() {
  const entries = useLiveQuery(() => db.body.orderBy('date').toArray(), [], [])
  const [field, setField] = useState<BodyField>('weight')
  const [edit, setEdit] = useState<BodyEntry | null>(null)
  const points = entries.filter((e) => e[field] != null).map((e) => ({ date: toTs(e.date), value: e[field]! }))
  const last = points[points.length - 1]
  const first = points[0]
  return (
    <>
      <Button variant="primary" className="w-full" onClick={() => setEdit({ date: dayKey(Date.now()), weight: entries.at(-1)?.weight })}>
        + Записать вес / замеры
      </Button>
      <Card>
        <div className="mb-2 flex flex-wrap gap-1">
          {BODY_FIELDS.map((f) => (
            <button key={f} onClick={() => setField(f)} className={`h-9 rounded-lg px-3 text-sm ${field === f ? 'bg-accent text-black' : 'bg-card2 text-muted'}`}>
              {BODY_LABELS[f].split(',')[0]}
            </button>
          ))}
        </div>
        {points.length ? (
          <>
            <p className="text-sm text-muted">
              Сейчас {kg(last.value)} · изменение {last.value - first.value >= 0 ? '+' : ''}{kg(last.value - first.value)} с {new Date(first.date).toLocaleDateString('ru-RU')}
            </p>
            <LineSeries data={points} dataKey="value" unit={field === 'weight' ? ' кг' : ' см'} />
          </>
        ) : (
          <p className="text-muted">Нет записей.</p>
        )}
      </Card>
      {[...entries].reverse().map((e) => (
        <Card key={e.id} onClick={() => setEdit(e)}>
          <p className="text-sm text-muted">{e.date.split('-').reverse().join('.')}</p>
          <p className="text-sm">
            {BODY_FIELDS.filter((f) => e[f] != null).map((f) => `${BODY_LABELS[f].split(',')[0]} ${kg(e[f]!)}`).join(' · ')}
          </p>
        </Card>
      ))}
      {edit && <BodyForm entry={edit} onClose={() => setEdit(null)} />}
    </>
  )
}

function BodyForm({ entry, onClose }: { entry: BodyEntry; onClose: () => void }) {
  const [v, setV] = useState(entry)
  return (
    <Sheet open onClose={onClose} title="Вес и замеры">
      <Field label="Дата"><input type="date" className={inputCls} value={v.date} onChange={(e) => setV({ ...v, date: e.target.value })} /></Field>
      <div className="grid grid-cols-2 gap-3">
        {BODY_FIELDS.map((f) => (
          <Field key={f} label={BODY_LABELS[f]}>
            <NumField allowEmpty value={v[f] ?? null} onChange={(n) => setV({ ...v, [f]: n ?? undefined })} placeholder="—" />
          </Field>
        ))}
      </div>
      <Button
        variant="primary"
        className="w-full"
        onClick={async () => {
          await db.body.put(v)
          onClose()
        }}
      >
        Сохранить
      </Button>
      {entry.id && (
        <Button
          variant="danger"
          className="w-full"
          onClick={async () => {
            await db.body.delete(entry.id!)
            onClose()
          }}
        >
          Удалить запись
        </Button>
      )}
    </Sheet>
  )
}
