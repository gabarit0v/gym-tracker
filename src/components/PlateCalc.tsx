import { useState } from 'react'
import { calcPlates } from '../lib/plates'
import { useSettings } from '../db/settings'
import { NumField, Sheet, kg } from './ui'

// Colors of real competition plates, so they are the same in every theme (variables in index.css)
const COLORS: Record<string, string> = {
  '25': 'bg-plate-25 text-white', '20': 'bg-plate-20 text-white', '15': 'bg-plate-15 text-black', '10': 'bg-plate-10 text-white',
  '5': 'bg-plate-5 text-black', '2.5': 'bg-plate-2 text-white', '1.25': 'bg-plate-1 text-black',
}

export function PlateCalc({ open, onClose, initial }: { open: boolean; onClose: () => void; initial: number }) {
  const s = useSettings()
  const [target, setTarget] = useState<number | null>(initial)
  const r = calcPlates(target ?? 0, s.barWeight, s.plates)
  return (
    <Sheet open={open} onClose={onClose} title="Калькулятор блинов">
      <div className="flex items-center gap-3">
        <span className="text-muted">Вес на штанге</span>
        <NumField value={target} onChange={setTarget} className="flex-1" big />
      </div>
      <p className="text-sm text-muted">Гриф {kg(s.barWeight)} кг. Блины на каждую сторону:</p>
      <div className="flex min-h-28 items-center gap-1 overflow-x-auto rounded-2xl bg-card2 p-3">
        <div className="h-3 w-10 shrink-0 rounded bg-plate-bar" />
        {r.perSide.map((p, i) => (
          <div
            key={`${i}-${p}`}
            className={`plate-in flex shrink-0 items-center justify-center rounded-md text-xs font-bold ring-1 ring-black/15 ${COLORS[String(p)] ?? 'bg-plate-1 text-black'}`}
            style={{ width: 24, height: 34 + Math.min(p, 25) * 2.4, animationDelay: `${Math.min(i, 7) * 25}ms` }}
          >
            <span className="-rotate-90 whitespace-nowrap">{kg(p)}</span>
          </div>
        ))}
        {!r.perSide.length && <span className="text-muted">только гриф</span>}
      </div>
      <p className="text-2xl font-bold tabular-nums">{r.perSide.length ? r.perSide.map(kg).join(' + ') : '—'}</p>
      {r.remainder !== 0 && <p className="text-sm text-warn">Точный вес собрать нельзя, ближайший: {kg(r.achieved)} кг</p>}
      <p className="text-xs text-muted">Вес грифа и набор блинов задаются в настройках.</p>
    </Sheet>
  )
}
