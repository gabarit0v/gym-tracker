import { useLens } from '../lib/lens'
import { go } from '../router'
import { DumbbellIcon, FeedIcon, HomeIcon, UserIcon } from './icons'

const TABS = [
  { path: '/', label: 'Главная', Icon: HomeIcon, screens: ['/', '/history', '/recap'] },
  { path: '/feed', label: 'Лента', Icon: FeedIcon, screens: ['/feed', '/post', '/u', '/people', '/requests'] },
  { path: '/programs', label: 'Тренировки', Icon: DumbbellIcon, screens: ['/programs', '/exercises', '/workout'] },
  { path: '/profile', label: 'Профиль', Icon: UserIcon, screens: ['/profile', '/stats', '/ai', '/settings', '/import'] },
]

/** `root` is the first part of the current path, `dot` marks something new on the home screen */
export function TabBar({ root, dot }: { root: string; dot: boolean }) {
  const at = Math.max(0, TABS.findIndex((t) => t.screens.includes(root)))
  const { lens, row, hover, bind, handled } = useLens({ count: TABS.length, index: at, grow: 1.2, onSelect: (i) => go(TABS[i].path) })
  const lit = hover ?? at
  return (
    <nav className="fixed inset-x-3 z-30 mx-auto max-w-96" style={{ bottom: 'var(--nav-gap)' }}>
      <div className="liquid relative h-16 rounded-full p-1.5">
        <div ref={row} {...bind} className="relative grid h-full touch-none grid-cols-4 select-none">
          <div ref={lens} className={`lens absolute inset-y-0 left-0 w-1/4 rounded-full ${hover !== null ? 'lens-on' : ''}`} />
          {TABS.map((t, i) => (
            <button
              key={t.path}
              aria-current={i === at ? 'page' : undefined}
              onClick={() => !handled() && go(t.path)} // keyboard and screen readers, touches are handled by the lens
              className={`no-press relative ${i === lit ? 'text-accent' : 'text-fg/80'}`}
            >
              <span data-lens className="flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold">
                <span className="relative">
                  <t.Icon size={24} />
                  {i === 0 && dot && <span className="absolute -top-0.5 -right-1 h-2.5 w-2.5 rounded-full bg-accent"><span className="sr-only">есть новое</span></span>}
                </span>
                {t.label}
              </span>
            </button>
          ))}
        </div>
      </div>
    </nav>
  )
}
