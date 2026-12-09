export interface PlateResult {
  /** Plates for ONE side of the bar, heaviest first */
  perSide: number[]
  /** Weight that is actually loaded with these plates */
  achieved: number
  /** target - achieved (positive = could not load exactly) */
  remainder: number
}

// Work in grams so 1.25 + 1.25 never becomes 2.4999999
const g = (kg: number) => Math.round(kg * 1000)

export function calcPlates(target: number, bar: number, plates: number[]): PlateResult {
  const sorted = [...plates].filter((p) => p > 0).sort((a, b) => b - a)
  if (target <= bar) return { perSide: [], achieved: bar, remainder: Math.max(0, Math.round((target - bar) * 1000) / 1000) }
  let side = Math.floor((g(target) - g(bar)) / 2)
  const perSide: number[] = []
  for (const p of sorted) {
    const pg = g(p)
    while (side >= pg) {
      perSide.push(p)
      side -= pg
    }
  }
  const achievedG = g(bar) + 2 * perSide.reduce((s, p) => s + g(p), 0)
  return {
    perSide,
    achieved: achievedG / 1000,
    remainder: (g(target) - achievedG) / 1000,
  }
}
