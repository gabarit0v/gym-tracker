import { useEffect } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './db/db'
import { seedIfEmpty } from './db/seed'
import { useRoute, go } from './router'
import { RestTimer } from './components/RestTimer'
import { DialogHost } from './components/dialog'
import { ChartIcon, DumbbellIcon, HomeIcon, NextIcon, SlidersIcon, SparkIcon } from './components/icons'
import { haptic } from './lib/motion'
import { HomeScreen } from './screens/Home'
import { WorkoutScreen } from './screens/Workout'
import { ProgramsScreen } from './screens/Programs'
import { ProgramEdit } from './screens/ProgramEdit'
import { ExercisesScreen } from './screens/Exercises'
import { StatsScreen } from './screens/Stats'
import { ExerciseStats } from './screens/ExerciseStats'
import { SessionView } from './screens/SessionView'
import { SettingsScreen } from './screens/Settings'
import { ImportScreen } from './screens/Import'
import { AiChat } from './screens/AiChat'
import { syncQuietly } from './cloud/cloud'

const TABS = [
  { path: '/', label: 'Главная', Icon: HomeIcon },
  { path: '/programs', label: 'Программы', Icon: DumbbellIcon },
  { path: '/stats', label: 'Статистика', Icon: ChartIcon },
  { path: '/ai', label: 'ИИ', Icon: SparkIcon },
  { path: '/settings', label: 'Настройки', Icon: SlidersIcon },
]

function Screen({ path }: { path: string }) {
  const [, a, b, c] = path.split('/')
  if (a === 'workout') return <WorkoutScreen />
  if (a === 'programs' && b) return <ProgramEdit id={+b} />
  if (a === 'programs') return <ProgramsScreen />
  if (a === 'exercises') return <ExercisesScreen />
  if (a === 'stats' && b === 'exercise' && c) return <ExerciseStats id={+c} />
  if (a === 'stats') return <StatsScreen />
  if (a === 'history' && b) return <SessionView id={+b} />
  if (a === 'settings') return <SettingsScreen />
  if (a === 'import') return <ImportScreen />
  if (a === 'ai') return <AiChat />
  return <HomeScreen />
}

function TabBar({ root, onWorkout }: { root: string; onWorkout: boolean }) {
  const on = (path: string) =>
    path === '/'
      ? root === '/' || onWorkout || root === '/history'
      : root.startsWith(path) || (path === '/programs' && root === '/exercises') || (path === '/settings' && root === '/import')
  const at = TABS.findIndex((t) => on(t.path))
  return (
    <nav className="fixed inset-x-3 z-30 mx-auto max-w-md" style={{ bottom: 'var(--nav-gap)' }}>
      <div className="glass relative grid h-16 grid-cols-5 rounded-full border border-line/70 px-1.5 shadow-float">
        <div className="absolute inset-x-1.5 inset-y-1.5">
          <div className={`t-spring h-full w-1/5 rounded-full bg-accent/14 ${at < 0 ? 'opacity-0' : ''}`} style={{ transform: `translateX(${Math.max(0, at) * 100}%)` }} />
        </div>
        {TABS.map((t, i) => (
          <button
            key={t.path}
            aria-current={i === at ? 'page' : undefined}
            onClick={() => {
              if (i !== at) haptic()
              go(t.path)
            }}
            className={`relative flex min-w-0 flex-col items-center justify-center gap-0.5 text-[10.5px] font-semibold ${i === at ? 'text-accent' : 'text-muted'}`}
          >
            <t.Icon size={23} />
            {t.label}
          </button>
        ))}
      </div>
    </nav>
  )
}

function ActivePill() {
  return (
    <button
      onClick={() => go('/workout')}
      className="float-in pointer-events-auto flex h-14 w-full items-center justify-between rounded-full bg-accent pr-4 pl-6 font-semibold text-on-accent shadow-float"
    >
      Тренировка идёт
      <span className="flex items-center gap-1 text-sm">Вернуться <NextIcon size={20} /></span>
    </button>
  )
}

export default function App() {
  const path = useRoute()
  const active = useLiveQuery(() => db.sessions.where('status').equals('active').count(), [], 0)
  useEffect(() => {
    void seedIfEmpty().then(syncQuietly)
    // ask the browser not to evict our IndexedDB under storage pressure
    void navigator.storage?.persist?.()
  }, [])
  const root = '/' + (path.split('/')[1] ?? '')
  const onWorkout = root === '/workout'

  return (
    <div className="min-h-full overflow-x-clip">
      <Screen key={path} path={path} />
      {/* everything that floats above the tab bar; the chat keeps its input field there, so step over it */}
      <div className={`bottom-safe pointer-events-none fixed inset-x-3 z-40 mx-auto flex max-w-xl flex-col gap-2 ${root === '/ai' ? 'pb-20' : ''}`}>
        {active > 0 && !onWorkout && <ActivePill />}
        <RestTimer />
      </div>
      <TabBar root={root} onWorkout={onWorkout} />
      <DialogHost />
      <div className="status-strip" />
    </div>
  )
}
