// Theme list. Colors themselves live in src/index.css under [data-theme] / [data-accent].
// `bg` is repeated here only for the phone status bar (theme-color) and must equal --color-bg
// of the theme: themes.test.ts checks that, and that index.html uses the same values.

export type Scheme = 'dark' | 'light'
export type ThemeMode = 'system' | Scheme
export type DarkTheme = 'graphite' | 'oled' | 'indigo' | 'ruby'
export type LightTheme = 'sand' | 'ice' | 'mint'
export type ThemeId = DarkTheme | LightTheme
export type AccentId = 'auto' | 'orange' | 'red' | 'pink' | 'violet' | 'blue' | 'teal' | 'green'

export interface Appearance {
  mode: ThemeMode
  dark: DarkTheme
  light: LightTheme
  accent: AccentId
}

/** Same look as before themes appeared, so nothing changes until the user picks something. */
export const DEFAULT_APPEARANCE: Appearance = { mode: 'dark', dark: 'graphite', light: 'sand', accent: 'auto' }

export const THEMES: { id: ThemeId; scheme: Scheme; name: string; bg: string; owner?: true }[] = [
  { id: 'graphite', scheme: 'dark', name: 'Графит', bg: '#0b0d10' },
  { id: 'oled', scheme: 'dark', name: 'OLED', bg: '#000000' },
  { id: 'indigo', scheme: 'dark', name: 'Индиго', bg: '#0c0d1c' },
  { id: 'ruby', scheme: 'dark', name: 'Рубин', bg: '#150306', owner: true },
  { id: 'sand', scheme: 'light', name: 'Песок', bg: '#f6f1e8' },
  { id: 'ice', scheme: 'light', name: 'Лёд', bg: '#eef3f9' },
  { id: 'mint', scheme: 'light', name: 'Мята', bg: '#edf6f0' },
]

/** Themes to choose from. A personal theme is offered only to the owner, or to whoever already has it on. */
export const themesFor = (scheme: Scheme, isOwner: boolean, chosen: ThemeId) =>
  THEMES.filter((t) => t.scheme === scheme && (!t.owner || isOwner || t.id === chosen))

export const ACCENTS: { id: AccentId; name: string }[] = [
  { id: 'auto', name: 'Как в теме' },
  { id: 'orange', name: 'Оранжевый' },
  { id: 'red', name: 'Красный' },
  { id: 'pink', name: 'Розовый' },
  { id: 'violet', name: 'Фиолетовый' },
  { id: 'blue', name: 'Синий' },
  { id: 'teal', name: 'Бирюзовый' },
  { id: 'green', name: 'Зелёный' },
]

export function resolveTheme(a: Appearance, systemDark: boolean): ThemeId {
  const dark = a.mode === 'system' ? systemDark : a.mode === 'dark'
  return dark ? a.dark : a.light
}

/** Drops unknown values (old or hand-edited backup) instead of showing a page without colors. */
export function normalizeAppearance(x: unknown): Appearance {
  const a = (x ?? {}) as Partial<Appearance>
  const theme = (id: unknown, scheme: Scheme) => THEMES.some((t) => t.id === id && t.scheme === scheme)
  return {
    mode: a.mode === 'system' || a.mode === 'light' || a.mode === 'dark' ? a.mode : DEFAULT_APPEARANCE.mode,
    dark: theme(a.dark, 'dark') ? a.dark! : DEFAULT_APPEARANCE.dark,
    light: theme(a.light, 'light') ? a.light! : DEFAULT_APPEARANCE.light,
    accent: ACCENTS.some((c) => c.id === a.accent) ? a.accent! : DEFAULT_APPEARANCE.accent,
  }
}
