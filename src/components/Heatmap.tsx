import { memo, useEffect, useRef, useState } from 'react'
import { dayKey, DAY, weekStart } from '../lib/dates'
import { Reveal } from './charts'

// rest day, one workout, two or more
const LEVELS = ['var(--color-heat-0)', 'var(--color-heat-1)', 'var(--color-heat-2)']
const cell = 14
const gap = 3
const HEIGHT = 7 * (cell + gap) + 18
const MONTHS = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек']

/** GitHub-style calendar: columns are weeks (Mon..Sun), last `weeks` weeks. */
export const Heatmap = memo(function Heatmap({ days, weeks = 26 }: { days: Map<string, number>; weeks?: number }) {
  const [sel, setSel] = useState<string | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  // newest weeks are on the right: start scrolled to the end
  useEffect(() => {
    if (scroller.current) scroller.current.scrollLeft = scroller.current.scrollWidth
  }, [weeks])
  const first = weekStart(Date.now()) - (weeks - 1) * 7 * DAY
  const cols: { date: Date; key: string }[][] = []
  for (let w = 0; w < weeks; w++) {
    const col = []
    for (let d = 0; d < 7; d++) {
      const date = new Date(first + (w * 7 + d) * DAY + 12 * 3600000) // noon avoids DST edge cases
      col.push({ date, key: dayKey(date) })
    }
    cols.push(col)
  }
  const today = dayKey(Date.now())
  return (
    <div>
      <Reveal id={String(weeks)}>
        <div ref={scroller} className="no-scrollbar overflow-x-auto">
          <svg width={weeks * (cell + gap) + 20} height={HEIGHT} className="block">
            {cols.map((col, w) =>
              col[0].date.getDate() <= 7 ? (
                <text key={`m${w}`} x={20 + w * (cell + gap)} y={10} fill="var(--color-muted)" fontSize={10}>{MONTHS[col[0].date.getMonth()]}</text>
              ) : null,
            )}
            {['пн', 'ср', 'пт'].map((l, i) => (
              <text key={l} x={0} y={18 + (i * 2) * (cell + gap) + 11} fill="var(--color-muted)" fontSize={9}>{l}</text>
            ))}
            {cols.map((col, w) =>
              col.map(({ key }, d) => {
                if (key > today) return null
                const n = days.get(key) ?? 0
                return (
                  <rect
                    key={key}
                    x={20 + w * (cell + gap)}
                    y={16 + d * (cell + gap)}
                    width={cell}
                    height={cell}
                    rx={4}
                    fill={LEVELS[Math.min(n, 2)]}
                    stroke={sel === key ? 'var(--color-fg)' : 'none'}
                    strokeWidth={2}
                    onClick={() => setSel(key)}
                  >
                    <title>{`${key}: ${n ? 'тренировка' : 'отдых'}`}</title>
                  </rect>
                )
              }),
            )}
          </svg>
        </div>
      </Reveal>
      <p className="mt-1 h-5 text-sm text-muted">{sel ? `${sel.split('-').reverse().join('.')}: ${days.get(sel) ? `тренировок ${days.get(sel)}` : 'отдых'}` : 'Нажмите на клетку, чтобы увидеть дату'}</p>
    </div>
  )
})
