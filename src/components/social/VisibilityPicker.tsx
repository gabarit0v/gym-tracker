import type { Visibility } from '../../db/types'
import { Segmented } from '../ui'

/** Says exactly who will see it: "all" in a private profile still means accepted followers */
export const visibilityNote = (v: Visibility, isPrivate: boolean) =>
  v === 'me'
    ? 'Тренировка сохранится только у вас: без публикации в ленте и без показа в истории профиля.'
    : v === 'followers' || isPrivate
      ? `Публикацию в ленте увидят только ваши подписчики${v === 'all' ? ', так как профиль закрыт' : '. В историю профиля тренировка не попадёт'}.`
      : 'Публикацию в ленте увидят все участники приложения.'

export function VisibilityPicker<T extends Visibility>({ value, onChange, isPrivate, options }: { value: T; onChange: (v: T) => void; isPrivate: boolean; options: [T, string][] }) {
  return (
    <div className="space-y-2">
      <Segmented value={value} onChange={onChange} options={options} />
      <p className="text-sm text-muted">{visibilityNote(value, isPrivate)}</p>
    </div>
  )
}
export const VISIBILITY: [Visibility, string][] = [['all', 'Все'], ['followers', 'Подписчики'], ['me', 'Только я']]
export const POST_VISIBILITY: [Exclude<Visibility, 'me'>, string][] = [['all', 'Все'], ['followers', 'Подписчики']]
