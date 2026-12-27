import { useSyncExternalStore } from 'react'
import { updateSettings, useSettings } from '../db/settings'
import { useCloud } from '../cloud/cloud'
import { haptic } from '../lib/motion'
import { ACCENTS, normalizeAppearance, resolveTheme, THEMES, themesFor, type Appearance, type Scheme, type ThemeMode } from '../theme/themes'
import { CheckIcon } from './icons'
import { Card, Segmented } from './ui'

const media = window.matchMedia('(prefers-color-scheme: dark)')
const watch = (f: () => void) => {
  media.addEventListener('change', f)
  return () => media.removeEventListener('change', f)
}

const MODES: [ThemeMode, string][] = [['system', 'Системная'], ['light', 'Светлая'], ['dark', 'Тёмная']]

export function AppearanceCard() {
  const a = normalizeAppearance(useSettings().appearance)
  const isOwner = useCloud().role === 'owner'
  const systemDark = useSyncExternalStore(watch, () => media.matches)
  const current = resolveTheme(a, systemDark)
  const scheme = THEMES.find((t) => t.id === current)!.scheme
  const set = (patch: Partial<Appearance>) => {
    haptic()
    void updateSettings({ appearance: { ...a, ...patch } })
  }
  const row = (s: Scheme, title?: string) => (
    <div className="space-y-2">
      {title && <p className="text-sm text-muted">{title}</p>}
      <div className="grid grid-cols-3 gap-2">
        {themesFor(s, isOwner, a[s]).map((t) => {
          const on = a[s] === t.id
          return (
            <button key={t.id} aria-pressed={on} onClick={() => set({ [s]: t.id })} className="text-center text-sm font-medium">
              {/* the attributes switch color variables inside this block, so the preview is always true to the theme */}
              <span data-theme={t.id} data-scheme={t.scheme} data-accent={a.accent} className="relative mb-1.5 block rounded-2xl border border-line bg-bg p-2 text-left">
                <span className="block rounded-xl bg-card p-2">
                  <span className="block h-1.5 w-8 rounded-full bg-fg" />
                  <span className="mt-1.5 block h-1.5 w-12 rounded-full bg-muted/60" />
                  <span className="mt-2.5 block h-4 rounded-md bg-accent" />
                </span>
                <span className={`t-pop absolute -top-1.5 -right-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-accent text-on-accent ${on ? '' : 'scale-50 opacity-0'}`}>
                  <CheckIcon size={15} strokeWidth={3.2} />
                </span>
              </span>
              <span className={on ? 'text-accent' : 'text-muted'}>{t.name}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
  return (
    <Card className="space-y-4">
      <Segmented value={a.mode} onChange={(mode) => set({ mode })} options={MODES} />
      {a.mode !== 'light' && row('dark', a.mode === 'system' ? 'Когда на телефоне тёмная тема' : undefined)}
      {a.mode !== 'dark' && row('light', a.mode === 'system' ? 'Когда на телефоне светлая тема' : undefined)}
      <div>
        <p className="mb-2 text-sm text-muted">Акцентный цвет: {ACCENTS.find((c) => c.id === a.accent)!.name.toLowerCase()}</p>
        <div className="grid grid-cols-4 justify-items-center gap-2">
          {ACCENTS.map((c) => (
            <button
              key={c.id}
              aria-label={c.name}
              aria-pressed={a.accent === c.id}
              onClick={() => set({ accent: c.id })}
              data-theme={current}
              data-scheme={scheme}
              data-accent={c.id}
              className="relative flex h-12 w-12 items-center justify-center rounded-full bg-accent text-on-accent"
            >
              <span className={`t-pop absolute -inset-1 rounded-full border-2 border-accent ${a.accent === c.id ? '' : 'scale-90 opacity-0'}`} />
              {a.accent === c.id ? <CheckIcon size={22} strokeWidth={3} /> : c.id === 'auto' && <span className="text-xs font-bold">Авто</span>}
            </button>
          ))}
        </div>
      </div>
    </Card>
  )
}
