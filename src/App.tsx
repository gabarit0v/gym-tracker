import { useEffect } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './db/db'
import { getSettings } from './db/settings'
import { freshRecap, recapPeriods } from './lib/recap'
import { seedIfEmpty } from './db/seed'
import { useRoute, go } from './router'
import { RestTimer } from './components/RestTimer'
import { DialogHost } from './components/dialog'
import { NextIcon } from './components/icons'
import { preloadCharts } from './components/charts'
import { TabBar } from './components/TabBar'
import { HomeScreen } from './screens/Home'
import { WorkoutScreen } from './screens/Workout'
import { FinishScreen } from './screens/FinishWorkout'
import { ProgramsScreen } from './screens/Programs'
import { ProgramEdit } from './screens/ProgramEdit'
import { ExercisesScreen } from './screens/Exercises'
import { StatsScreen } from './screens/Stats'
import { ExerciseStats } from './screens/ExerciseStats'
import { SessionView } from './screens/SessionView'
import { SettingsScreen } from './screens/Settings'
import { ImportScreen } from './screens/Import'
import { ProfileScreen } from './screens/Profile'
import { RecapList, RecapScreen } from './screens/Recap'
import { AiChat } from './screens/AiChat'
import { FeedScreen } from './screens/Feed'
import { PostScreen } from './screens/Post'
import { PersonScreen } from './screens/Person'
import { CompareScreen } from './screens/Compare'
import { PersonHistoryScreen } from './screens/PersonHistory'
import { FollowListScreen, PeopleScreen, RequestsScreen } from './screens/People'
import { ProfileEdit } from './screens/ProfileEdit'
import { LoginScreen, Welcome } from './screens/Login'
import { AdminScreen } from './screens/Admin'
import { refreshProfile, syncQuietly } from './cloud/cloud'
import { useWaiting, watchRequests } from './cloud/admin'
import { watchBackup } from './cloud/backup'
import { watchTraining } from './cloud/training'
import { decideWelcome, useWelcome } from './lib/welcome'
import { watchOutbox } from './cloud/publish'

function Screen({ path }: { path: string }) {
  const [, a, b, c, d] = path.split('/')
  if (a === 'workout' && b === 'save') return <FinishScreen />
  if (a === 'workout') return <WorkoutScreen />
  if (a === 'programs' && b) return <ProgramEdit id={+b} />
  if (a === 'programs') return <ProgramsScreen />
  if (a === 'exercises') return <ExercisesScreen />
  if (a === 'stats' && b === 'exercise' && c) return <ExerciseStats id={+c} />
  if (a === 'stats') return <StatsScreen />
  if (a === 'history' && b) return <SessionView id={+b} />
  if (a === 'settings') return <SettingsScreen />
  if (a === 'login') return <LoginScreen />
  if (a === 'admin') return <AdminScreen />
  if (a === 'import') return <ImportScreen />
  if (a === 'ai') return <AiChat />
  if (a === 'feed') return <FeedScreen />
  if (a === 'post' && b) return <PostScreen id={b} />
  if (a === 'u' && b && (c === 'followers' || c === 'following')) return <FollowListScreen id={b} kind={c} />
  if (a === 'u' && b && c === 'compare') return <CompareScreen id={b} exercise={d && decodeURIComponent(d)} />
  if (a === 'u' && b && c === 'history') return <PersonHistoryScreen id={b} />
  if (a === 'u' && b) return <PersonScreen id={b} />
  if (a === 'people') return <PeopleScreen />
  if (a === 'requests') return <RequestsScreen />
  if (a === 'profile' && b === 'edit') return <ProfileEdit />
  if (a === 'profile') return <ProfileScreen />
  if (a === 'recap') return b ? <RecapScreen id={b} /> : <RecapList />
  return <HomeScreen />
}

function ActivePill() {
  return (
    <button
      onClick={() => go('/workout')}
      className="float-in pointer-events-auto flex h-14 w-full items-center justify-between rounded-full bg-accent pr-4 pl-6 font-semibold text-on-accent shadow-float"
    >
      Тренировка начата
      <span className="flex items-center gap-1 text-sm">Вернуться <NextIcon size={20} /></span>
    </button>
  )
}

export default function App() {
  const path = useRoute()
  const welcome = useWelcome()
  const requests = useWaiting()
  const active = useLiveQuery(() => db.sessions.where('status').equals('active').count(), [], 0)
  // reads only the dates from the index, so it stays cheap while sets are being saved
  const newRecap = useLiveQuery(
    async () => {
      const dates = (await db.sessions.orderBy('startedAt').keys()) as number[]
      const periods = recapPeriods(dates.map((startedAt) => ({ status: 'done', startedAt })))
      return !!freshRecap(periods, (await getSettings()).recapSeen, Date.now())
    },
    [],
    false,
  )
  useEffect(() => {
    // the first screen has to know whether the app is new before the demo data appears
    void decideWelcome().catch(() => false).then(seedIfEmpty).then(syncQuietly)
    // ask the browser not to evict our IndexedDB under storage pressure
    void navigator.storage?.persist?.()
    void refreshProfile()
    const stop = [watchOutbox(), watchTraining(), watchRequests(), watchBackup(), preloadCharts()]
    return () => stop.forEach((f) => f())
  }, [])
  const root = '/' + (path.split('/')[1] ?? '')
  const onWorkout = root === '/workout'

  if (welcome.show === null) return null
  if (welcome.show)
    return (
      <>
        <Welcome onDone={welcome.done} />
        <DialogHost />
        <div className="status-strip" />
      </>
    )

  return (
    <div className="screen overflow-x-clip">
      <Screen key={path} path={path} />
      {/* everything that floats above the tab bar; the chat keeps its input field there, so step over it */}
      <div className={`bottom-safe pointer-events-none fixed inset-x-3 z-40 mx-auto flex max-w-xl flex-col gap-2 ${root === '/ai' ? 'pb-20' : ''}`}>
        {active > 0 && !onWorkout && <ActivePill />}
        <RestTimer />
      </div>
      <TabBar root={root} dot={newRecap} requests={requests} />
      <DialogHost />
      <div className="status-strip" />
    </div>
  )
}
