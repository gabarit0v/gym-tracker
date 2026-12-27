import type { ReactNode } from 'react'
import { go } from '../router'
import { ImportIcon } from './icons'
import { Button, Card } from './ui'

const B = ({ children }: { children: ReactNode }) => <b className="font-semibold text-fg">{children}</b>

// the menu path is from help.hevyapp.com, "Import Strong App CSV Files and Export Your Data in Hevy"
const STEPS: [string, ReactNode][] = [
  ['Откройте профиль в Hevy', <>Запустите приложение Hevy и перейдите на вкладку <B>Profile</B> («Профиль»).</>],
  ['Перейдите в настройки', <>Нажмите значок настроек (<B>Settings</B>) и выберите раздел <B>Export &amp; Import Data</B>.</>],
  ['Выгрузите тренировки', <>Нажмите <B>Export Data</B>, затем <B>Export Workouts</B>. Hevy подготовит файл в формате CSV со всей историей.</>],
  ['Сохраните файл на телефон', <>На iPhone выберите <B>«Сохранить в Файлы»</B>, на Android файл попадёт в папку <B>«Загрузки»</B>. Если Hevy пришлёт файл письмом, сохраните вложение так же.</>],
  ['Выберите файл здесь', <>Вернитесь в Hevy Pro и нажмите кнопку ниже. Перед сохранением приложение покажет, сколько тренировок найдено.</>],
]

export function HevySteps() {
  return (
    <Card className="space-y-4">
      <div>
        <h2 className="text-lg font-bold tracking-tight">Перенос истории из Hevy</h2>
        <p className="mt-1 text-sm text-muted">Займёт около двух минут. Данные в Hevy останутся без изменений.</p>
      </div>
      <ol className="space-y-4">
        {STEPS.map(([title, text], i) => (
          <li key={title} className="flex gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent/12 text-sm font-bold text-accent">{i + 1}</span>
            <div className="min-w-0 pt-1">
              <p className="font-semibold">{title}</p>
              <p className="mt-0.5 text-sm text-muted">{text}</p>
            </div>
          </li>
        ))}
      </ol>
      <p className="border-t border-line pt-3 text-sm text-muted">
        В русской версии Hevy названия пунктов могут отличаться: ищите слово «Экспорт». Замеры тела выгружаются там же отдельным файлом (<B>Export Measurements</B>). Программы в файл не входят, их нужно создать в разделе «Тренировки».
      </p>
    </Card>
  )
}

/** Right after registration: the best moment to bring the history along */
export function HevyOffer({ onGo }: { onGo?: () => void }) {
  return (
    <Card className="space-y-3 ring-1 ring-accent/50">
      <div className="flex gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent/12 text-accent"><ImportIcon /></span>
        <div>
          <p className="text-lg font-bold tracking-tight">Перенести данные из Hevy?</p>
          <p className="mt-0.5 text-sm text-muted">Если вы вели тренировки в Hevy, загрузите всю историю сюда: рекорды, графики и рабочие веса будут доступны сразу. Одобрения заявки ждать не нужно.</p>
        </div>
      </div>
      <Button
        variant="primary"
        className="min-h-14 w-full"
        onClick={() => {
          onGo?.()
          go('/import')
        }}
      >
        Показать инструкцию
      </Button>
    </Card>
  )
}
