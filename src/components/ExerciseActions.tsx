import type { ReactNode } from 'react'
import { placeInSet, type Grouped } from '../lib/supersets'
import { SetPill } from './superset'
import { Sheet } from './ui'

export interface Action {
  icon: ReactNode
  label: string
  onClick: () => void
  danger?: boolean
}

/** A menu of actions, one row each */
export function ActionList({ actions }: { actions: (Action | false | undefined)[] }) {
  return (
    <div className="divide-y divide-line overflow-hidden rounded-2xl bg-card2">
      {actions.map((a) => a && (
        <button key={a.label} className={`tap-soft flex min-h-15 w-full items-center gap-4 px-4 text-left font-semibold ${a.danger ? 'text-danger' : ''}`} onClick={a.onClick}>
          <span className="shrink-0">{a.icon}</span>
          {a.label}
        </button>
      ))}
    </div>
  )
}

/** Choose the partner: the exercise will move next to it */
export function SupersetSheet<T extends Grouped>({ list, uid, label, onPick, onClose }: { list: T[]; uid: string; label: (e: T) => string; onPick: (target: string) => void; onClose: () => void }) {
  const me = list.find((e) => e.uid === uid)
  return (
    <Sheet open onClose={onClose} title="Объединить в суперсет">
      <p className="text-sm text-muted">Выберите упражнение для пары{me ? ` с «${label(me)}»` : ''}. Они встанут рядом, а таймер отдыха запустится после последнего упражнения в блоке.</p>
      <div className="divide-y divide-line overflow-hidden rounded-2xl bg-card2">
        {list.map((e, i) => e.uid !== uid && (
          <button key={e.uid} className="tap-soft flex min-h-15 w-full items-center justify-between gap-3 px-4 py-2 text-left font-medium" onClick={() => onPick(e.uid)}>
            <span className="min-w-0">{label(e)}</span>
            <SetPill place={placeInSet(list, i)} />
          </button>
        ))}
      </div>
    </Sheet>
  )
}
