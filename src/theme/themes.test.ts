import { describe, expect, it } from 'vitest'
import html from '../../index.html?raw'
import cssRaw from '../index.css?raw'
import { ACCENTS, DEFAULT_APPEARANCE, normalizeAppearance, resolveTheme, THEMES, themesFor, type AccentId, type ThemeId } from './themes'

const css = cssRaw.replace(/\/\*[\s\S]*?\*\//g, '')

type Vars = Record<string, string>
const block = (selector: string): Vars => {
  const at = css.indexOf(selector + ' {')
  if (at < 0) return {}
  const body = css.slice(at + selector.length, css.indexOf('}', at))
  return Object.fromEntries([...body.matchAll(/--color-([\w-]+):\s*(#[0-9a-f]{6})/g)].map((m) => [m[1], m[2]]))
}

/** Final variables of a theme + accent, applied in the same order as in the CSS file. */
const vars = (id: ThemeId, accent: AccentId): Vars => {
  const scheme = THEMES.find((t) => t.id === id)!.scheme
  return {
    ...block('@theme static'),
    ...block(`[data-scheme='${scheme}']`),
    ...block(`[data-theme='${id}']`),
    ...(accent === 'auto' ? {} : { ...block(`[data-scheme='${scheme}']:not([data-accent='auto'])`), ...block(`[data-scheme='${scheme}'][data-accent='${accent}']`) }),
  }
}

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
const lum = (c: number[]) => {
  const [r, g, b] = c.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: number[], b: number[]) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}
/** `color` at `alpha` over `under`, for tinted backgrounds like bg-ok/12 */
const tint = (color: string, under: string, alpha: number) => rgb(color).map((v, i) => v * alpha + rgb(under)[i] * (1 - alpha))

describe('contrast (WCAG AA, 4.5:1 for text)', () => {
  for (const t of THEMES)
    for (const a of ACCENTS)
      it(`${t.id} + ${a.id}`, () => {
        const v = vars(t.id, a.id)
        const bad: string[] = []
        const check = (name: string, fg: number[], bg: number[], min = 4.5) => {
          const c = contrast(fg, bg)
          if (c < min) bad.push(`${name} ${c.toFixed(2)}`)
        }
        for (const s of ['bg', 'card', 'card2'])
          for (const ink of ['fg', 'muted', 'accent', 'ok', 'warn', 'danger', 'drop']) check(`${ink} on ${s}`, rgb(v[ink]), rgb(v[s]))
        for (const f of ['accent', 'ok']) check(`on-${f}`, rgb(v[`on-${f}`]), rgb(v[f]))
        check('on-danger', rgb(v['on-danger']), rgb(v['danger-fill']))
        // tinted surfaces
        for (const ink of ['fg', 'muted']) for (const c of ['ok', 'accent', 'warn']) check(`${ink} on ${c} tint`, rgb(v[ink]), tint(v[c], v.card, 0.12))
        for (const c of ['accent', 'warn', 'drop', 'danger']) check(`${c} on own tint`, rgb(v[c]), tint(v[c], v.card, 0.12))
        for (const n of [1, 2, 3, 4, 5]) {
          check(`superset ${n}`, rgb(v[`set-${n}`]), rgb(v.card))
          check(`superset ${n} on own tint`, rgb(v[`set-${n}`]), tint(v[`set-${n}`], v.card, 0.12))
          check(`superset ${n} on card2 tint`, rgb(v[`set-${n}`]), tint(v[`set-${n}`], v.card2, 0.12))
        }
        expect(bad).toEqual([])
      })
})

describe('theme list', () => {
  it('chart colors are kept in the build even though only code uses them', () => {
    expect(css).toContain('@theme static {')
  })
  it('status bar color equals the page background in CSS and index.html', () => {
    for (const t of THEMES) {
      expect(vars(t.id, 'auto').bg).toBe(t.bg)
      expect(html).toContain(`${t.id}: '${t.bg}'`)
    }
  })
  it('graphite block repeats the defaults', () => {
    expect(block('@theme static')).toMatchObject(block(`[data-theme='graphite']`))
    expect(Object.keys(block(`[data-theme='graphite']`))).toEqual(Object.keys(block(`[data-theme='oled']`)))
  })
  it('every accent is defined for both schemes', () => {
    for (const a of ACCENTS) if (a.id !== 'auto') for (const s of ['dark', 'light']) expect(block(`[data-scheme='${s}'][data-accent='${a.id}']`).accent).toBeTruthy()
  })
  it('follows the phone only in system mode', () => {
    const a = { ...DEFAULT_APPEARANCE, dark: 'oled', light: 'ice' } as const
    expect(resolveTheme({ ...a, mode: 'system' }, true)).toBe('oled')
    expect(resolveTheme({ ...a, mode: 'system' }, false)).toBe('ice')
    expect(resolveTheme({ ...a, mode: 'light' }, true)).toBe('ice')
    expect(resolveTheme({ ...a, mode: 'dark' }, false)).toBe('oled')
  })
  it('offers the personal theme only to the owner', () => {
    const ids = (owner: boolean, chosen: ThemeId) => themesFor('dark', owner, chosen).map((t) => t.id)
    expect(ids(true, 'graphite')).toContain('ruby')
    expect(ids(false, 'graphite')).toEqual(['graphite', 'oled', 'indigo'])
    expect(ids(false, 'ruby')).toContain('ruby') // signed out: the chosen one stays visible
  })
  it('replaces unknown values with defaults', () => {
    expect(normalizeAppearance(undefined)).toEqual(DEFAULT_APPEARANCE)
    expect(normalizeAppearance({ mode: 'x', dark: 'sand', light: 'mint', accent: 'neon' })).toEqual({ ...DEFAULT_APPEARANCE, light: 'mint' })
  })
})
