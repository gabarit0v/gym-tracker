/** Russian plural form: plural(3, 'неделя', 'недели', 'недель') -> 'недели' */
export function plural(n: number, one: string, few: string, many: string): string {
  const d = Math.abs(n) % 100
  if (d > 10 && d < 20) return many
  return d % 10 === 1 ? one : d % 10 >= 2 && d % 10 <= 4 ? few : many
}
