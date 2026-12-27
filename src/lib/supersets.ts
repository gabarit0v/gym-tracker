/** Exercises with the same letter form a superset. Here a superset is always one block: its exercises stand side by side. */
export interface Grouped {
  uid: string
  superset?: string
}

/** How many colors there are, see --color-set-* in src/index.css */
export const SET_COLORS = 5
export const setColor = (letter: string) => (Math.max(0, letter.charCodeAt(0) - 65) % SET_COLORS) + 1

const without = <T extends Grouped>(e: T): T => (e.superset ? { ...e, superset: undefined } : e)

/** A superset of one exercise is not a superset */
function dropSingles<T extends Grouped>(list: T[]): T[] {
  const n = new Map<string, number>()
  for (const e of list) if (e.superset) n.set(e.superset, (n.get(e.superset) ?? 0) + 1)
  return list.map((e) => (e.superset && n.get(e.superset)! < 2 ? without(e) : e))
}

/** Pulls every superset together at the place of its first exercise. The order is otherwise kept. */
export function gather<T extends Grouped>(list: T[]): T[] {
  const out: T[] = []
  for (const e of list) {
    if (!e.superset) out.push(e)
    else if (!out.some((x) => x.superset === e.superset)) out.push(...list.filter((x) => x.superset === e.superset))
  }
  return dropSingles(out)
}

function freeLetter(list: Grouped[]): string {
  for (let i = 0; i < 26; i++) {
    const l = String.fromCharCode(65 + i)
    if (!list.some((e) => e.superset === l)) return l
  }
  return 'A'
}

/** `uid` jumps to `target` and joins its superset (or they start a new one). It stays on the side it came from. */
export function join<T extends Grouped>(list: T[], uid: string, target: string): T[] {
  const from = list.findIndex((e) => e.uid === uid)
  const to = list.findIndex((e) => e.uid === target)
  if (from < 0 || to < 0 || from === to) return list
  const letter = list[to].superset ?? freeLetter(list)
  if (list[from].superset === letter) return list
  const rest = list.filter((e) => e.uid !== uid).map((e) => (e.uid === target ? { ...e, superset: letter } : e))
  const block = rest.flatMap((e, i) => (e.superset === letter ? [i] : []))
  rest.splice(from < to ? block[0] : block[block.length - 1] + 1, 0, { ...list[from], superset: letter })
  return gather(rest)
}

/** Leaves the superset and steps out of the block, so that the others stay together. */
export function leave<T extends Grouped>(list: T[], uid: string): T[] {
  const me = list.find((e) => e.uid === uid)
  if (!me?.superset) return list
  const block = list.filter((e) => e.superset === me.superset)
  const rest = list.filter((e) => e.uid !== uid)
  const first = block[0].uid === uid
  const near = rest.findIndex((e) => e.uid === (first ? block[1] : block[block.length - 1].uid === uid ? block[block.length - 2] : block[block.length - 1])?.uid)
  rest.splice(first ? near : near + 1, 0, without(me))
  return dropSingles(rest)
}

/**
 * Drag and drop: dropped between two exercises of a superset, it joins them;
 * dragged away from its own superset, it leaves it.
 */
export function reorder<T extends Grouped>(list: T[], from: number, to: number): T[] {
  if (from === to || !list[from] || !list[to]) return list
  const out = [...list]
  const [me] = out.splice(from, 1)
  const above = out[to - 1]?.superset
  const below = out[to]?.superset
  const letter = above && above === below ? above : me.superset && (above === me.superset || below === me.superset) ? me.superset : undefined
  out.splice(to, 0, letter === me.superset ? me : { ...me, superset: letter })
  return dropSingles(out)
}

export const removeOne = <T extends Grouped>(list: T[], uid: string): T[] => dropSingles(list.filter((e) => e.uid !== uid))

/** Where the exercise stands inside its superset: 1, 2, 3... */
export function placeInSet(list: Grouped[], i: number) {
  const letter = list[i].superset
  if (!letter) return null
  const block = list.filter((e) => e.superset === letter)
  return { letter, color: setColor(letter), n: block.indexOf(list[i]) + 1, first: list[i - 1]?.superset !== letter, last: list[i + 1]?.superset !== letter }
}
