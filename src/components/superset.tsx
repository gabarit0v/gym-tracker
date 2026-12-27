import type { placeInSet } from '../lib/supersets'

// whole class names: Tailwind only keeps what it can find in the source
const LOOK = [
  { bar: 'bg-set-1', pill: 'bg-set-1/12 text-set-1', ring: 'ring-set-1/45' },
  { bar: 'bg-set-2', pill: 'bg-set-2/12 text-set-2', ring: 'ring-set-2/45' },
  { bar: 'bg-set-3', pill: 'bg-set-3/12 text-set-3', ring: 'ring-set-3/45' },
  { bar: 'bg-set-4', pill: 'bg-set-4/12 text-set-4', ring: 'ring-set-4/45' },
  { bar: 'bg-set-5', pill: 'bg-set-5/12 text-set-5', ring: 'ring-set-5/45' },
]
export type SetPlace = ReturnType<typeof placeInSet>

/** Cards of one superset look like one block: tight gaps, soft inner corners, a frame in the color of the superset */
export function blockClass(p: SetPlace) {
  if (!p) return ''
  return `relative ring-1 ${LOOK[p.color - 1].ring} ${p.first ? '' : 'rounded-t-lg'} ${p.last ? '' : 'rounded-b-lg mb-1.5!'}`
}

/** The line that ties the exercises together; it also covers the gap between the cards */
export function SetBar({ place }: { place: SetPlace }) {
  if (!place) return null
  return <span aria-hidden="true" className={`absolute left-1.5 w-1 rounded-full ${LOOK[place.color - 1].bar} ${place.first ? 'top-5' : 'top-0'} ${place.last ? 'bottom-5' : '-bottom-2'}`} />
}

export function SetPill({ place, long }: { place: SetPlace; long?: boolean }) {
  if (!place) return null
  return (
    <span className={`inline-flex h-6 shrink-0 items-center rounded-full px-2.5 text-xs font-bold ${LOOK[place.color - 1].pill}`}>
      {long ? `Суперсет ${place.letter} · ` : ''}{place.letter}{place.n}
    </span>
  )
}
