import { useEffect } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './db/db'
import { seedIfEmpty } from './db/seed'
import { useRoute, go } from './router'
import { RestTimer } from './components/RestTimer'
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
  { path: '/', label: 'Главная', icon: '🏠' },
  { path: '/programs', label: 'Программы', icon: '📋' },
  { path: '/stats', label: 'Статистика', icon: '📈' },
  { path: '/ai', label: 'ИИ', icon: '🤖' },
  { path: '/settings', label: 'Настройки', icon: '⚙️' },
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
    <div className="min-h-full">
      <Screen key={path} path={path} />
      {active > 0 && !onWorkout && (
        <button onClick={() => go('/workout')} className="bottom-safe fixed inset-x-0 z-30 mx-auto block w-[calc(100%-1.5rem)] max-w-xl rounded-2xl bg-accent py-3 font-semibold text-black shadow-xl">
          Тренировка идёт → вернуться
        </button>
      )}
      <RestTimer />
      <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg/95 backdrop-blur">
        <div className="mx-auto flex max-w-xl">
          {TABS.map((t) => {
            const on = t.path === '/' ? root === '/' || onWorkout || root === '/history' : root.startsWith(t.path) || (t.path === '/programs' && root === '/exercises') || (t.path === '/settings' && root === '/import')
            return (
              <button key={t.path} onClick={() => go(t.path)} className={`flex h-16 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] ${on ? 'text-accent' : 'text-muted'}`}>
                <span className="text-xl leading-none">{t.icon}</span>
                {t.label}
              </button>
            )
          })}
        </div>
      </nav>
    </div>
  )
}
