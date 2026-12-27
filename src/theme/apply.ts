import { liveQuery } from 'dexie'
import { getSettings } from '../db/settings'
import { reducedMotion } from '../lib/motion'
import { normalizeAppearance, resolveTheme, THEMES, type Appearance } from './themes'

// Settings live in IndexedDB, which can only be read asynchronously: too late for the first paint.
// So the choice is mirrored to localStorage, and a tiny script in index.html applies it
// before anything is drawn. The settings stay the source of truth.
const KEY = 'appearance'
const systemDark = window.matchMedia('(prefers-color-scheme: dark)')
let current: Appearance | null = null

function paint() {
  if (!current) return
  const id = resolveTheme(current, systemDark.matches)
  const theme = THEMES.find((t) => t.id === id)!
  const root = document.documentElement
  const accent = current.accent
  const set = () => {
    root.dataset.theme = id
    root.dataset.scheme = theme.scheme
    root.dataset.accent = accent
  }
  const changed = root.dataset.theme !== id || root.dataset.accent !== accent
  // older browsers switch instantly
  if (changed && 'startViewTransition' in document && !reducedMotion()) document.startViewTransition(set)
  else set()
  root.style.backgroundColor = '' // set by index.html for the very first frame, CSS takes over
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.bg)
}

/** Keeps the page in sync with the settings, including after restoring a backup. */
export function watchAppearance() {
  systemDark.addEventListener('change', paint)
  liveQuery(getSettings).subscribe({
    next: (s) => {
      current = normalizeAppearance(s.appearance)
      try {
        localStorage.setItem(KEY, JSON.stringify(current))
      } catch {
        /* storage is full or blocked: the theme still works, only the first frame may differ */
      }
      paint()
    },
    error: () => undefined,
  })
}
