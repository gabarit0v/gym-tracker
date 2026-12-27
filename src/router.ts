import { useEffect, useState } from 'react'
import { nextNav } from './lib/nav'

// Hash routing works on GitHub Pages without any server config
const read = () => window.location.hash.replace(/^#/, '') || '/'

let stack = [read()]
/** a screen that is over (a saved workout): "back" steps over it */
let over: string | null = null
const scrollAt = new Map<string, number>()
// we restore the position ourselves: the list has to be drawn first
window.history.scrollRestoration = 'manual'

/** Going back returns to the same place in the list. Waits a little, because lists are read from the database. */
function restoreScroll(y: number) {
  let tries = 0
  const path = read()
  const step = () => {
    if (read() !== path) return
    if (document.documentElement.scrollHeight >= y + window.innerHeight || tries++ > 20) window.scrollTo(0, y)
    else requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}

export function useRoute() {
  const [path, setPath] = useState(read)
  useEffect(() => {
    const on = () => {
      const next = read()
      if (next === over) return window.history.back()
      scrollAt.set(stack[stack.length - 1], window.scrollY)
      const nav = nextNav(stack, next)
      stack = nav.stack
      // CSS picks the slide direction from this attribute
      document.documentElement.dataset.nav = nav.kind
      setPath(next)
      window.scrollTo(0, 0)
      const y = nav.kind === 'pop' ? scrollAt.get(next) : 0
      if (y) restoreScroll(y)
    }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return path
}

export const go = (path: string) => {
  if (path === over) over = null
  // tapping the tab you are already on scrolls to the top, like in iOS apps
  if (read() === path) window.scrollTo({ top: 0, behavior: 'smooth' })
  else window.location.hash = path
}

/** Opens a screen instead of the current one, which has done its job. "Back" will also skip `finished`. */
export const replace = (path: string, finished: string | null = null) => {
  over = finished
  if (stack.length > 1) stack = stack.slice(0, -1)
  window.location.replace('#' + path)
}

export const back = () => window.history.back()
