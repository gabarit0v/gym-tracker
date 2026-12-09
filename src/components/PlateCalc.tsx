import { useState } from 'react'
import { calcPlates } from '../lib/plates'
import { useSettings } from '../db/settings'
import { NumField, Sheet, kg } from './ui'

const COLORS: Record<string, string> = { '25': 'bg-red-600', '20': 'bg-blue-600', '15': 'bg-yellow-500', '10': 'bg-green-600', '5': 'bg-white', '2.5': 'bg-zinc-500', '1.25': 'bg-zinc-400' }

export function PlateCalc({ open, onClose, initial }: { open: boolean; onClose: () => void; initial: number }) {
  const s = useSettings()
  const [target, setTarget] = useState<number | null>(initial)
  const r = calcPlates(target ?? 0, s.barWeight, s.plates)
  return (
    <Sheet open={open} onClose={onClose} title="Калькулятор блинов">
      <div className="flex items-center gap-3">
        <span className="text-muted">Вес на штанге</span>
        <NumField value={target} onChange={setTarget} className="flex-1" />
      </div>
      <p className="text-sm text-muted">Гриф {kg(s.barWeight)} кг. Блины на каждую сторону:</p>
      <div className="flex min-h-24 items-center gap-1 rounded-xl bg-card2 p-3">
        <div className="h-3 w-10 rounded bg-zinc-400" />
        {r.perSide.map((p, i) => (
          <div
            key={i}
            className={`flex items-center justify-center rounded text-xs font-bold text-black ${COLORS[String(p)] ?? 'bg-zinc-300'}`}
            style={{ width: 22, height: 30 + Math.min(p, 25) * 2.4 }}
          >
            <span className="-rotate-90 whitespace-nowrap">{kg(p)}</span>
          </div>
        ))}
        {!r.perSide.length && <span className="text-muted">только гриф</span>}
      </div>
      <p className="text-lg">{r.perSide.length ? r.perSide.map(kg).join(' + ') : '—'}</p>
      {r.remainder !== 0 && <p className="text-sm text-yellow-400">Точно не собрать: получится {kg(r.achieved)} кг</p>}
      <p className="text-xs text-muted">Гриф и набор блинов меняются в Настройках.</p>
    </Sheet>
  )
}
