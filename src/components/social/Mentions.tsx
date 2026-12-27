import { useEffect, useRef, useState } from 'react'
import { toCloudError } from '../../cloud/errors'
import { useRemote } from '../../cloud/remoteData'
import { findPerson, getFollowers, getFollowing, searchPeople, type Person } from '../../cloud/social'
import { putMention, splitMentions, typedMention } from '../../lib/mentions'
import { go } from '../../router'
import { alertDialog } from '../dialog'
import { Avatar, personName } from './Avatar'

const openPerson = async (name: string) => {
  try {
    const p = await findPerson(name)
    if (p) go(`/u/${p.user_id}`)
    else await alertDialog('Участник не найден', `Участника @${name} нет в приложении. Возможно, имя пользователя изменилось.`)
  } catch (e) {
    await alertDialog('Не удалось открыть профиль', toCloudError(e).message)
  }
}

/** Text of a post or a comment: "@name" opens the profile */
export function MentionText({ text }: { text: string }) {
  return (
    <>
      {splitMentions(text).map((p, i) =>
        typeof p === 'string' ? p : (
          <button key={i} className="no-press font-semibold text-accent" onClick={(e) => { e.stopPropagation(); void openPerson(p.name) }}>@{p.name}</button>
        ),
      )}
    </>
  )
}

/** Those I follow and my followers: the people one trains with */
const friendsOf = async (me: string) => {
  const [a, b] = await Promise.all([getFollowing(me), getFollowers(me)])
  return [...new Map([...a, ...b].map((p) => [p.user_id, p])).values()]
}
const MAX = 5

/** A text field where "@" opens the list of people. `me` null = no account, just a text field. */
export function MentionArea({ value, onChange, me, className = '', placeholder }: { value: string; onChange: (v: string) => void; me: string | null; className?: string; placeholder?: string }) {
  const area = useRef<HTMLTextAreaElement>(null)
  const [at, setAt] = useState<{ from: number; query: string } | null>(null)
  const look = () => {
    const el = area.current
    setAt(me && el && el.selectionStart === el.selectionEnd ? typedMention(el.value, el.selectionStart) : null)
  }
  const pick = (p: Person) => {
    const el = area.current!
    const next = putMention(value, at!.from, el.selectionStart, p.username)
    onChange(next.text)
    setAt(null)
    el.focus() // still inside the tap, otherwise iPhone hides the keyboard
    requestAnimationFrame(() => el.setSelectionRange(next.caret, next.caret))
  }
  return (
    <div>
      <textarea
        ref={area}
        className={className}
        value={value}
        maxLength={1000}
        placeholder={placeholder}
        aria-label="Описание"
        onChange={(e) => { onChange(e.target.value); look() }}
        onSelect={look}
        onBlur={() => setTimeout(() => document.activeElement !== area.current && setAt(null), 150)}
      />
      {me && at && <Suggestions me={me} query={at.query} onPick={pick} />}
    </div>
  )
}

function Suggestions({ me, query, onPick }: { me: string; query: string; onPick: (p: Person) => void }) {
  const q = query.toLowerCase()
  const [asked, setAsked] = useState('')
  // everybody else is searched on the server when the typing pauses
  useEffect(() => {
    const t = setTimeout(() => setAsked(q), 300)
    return () => clearTimeout(t)
  }, [q])
  const friends = useRemote(`people:mention:${me}`, () => friendsOf(me))
  const others = useRemote(`people:search:${asked}`, () => searchPeople(asked))
  const fits = (p: Person) => p.user_id !== me && (p.username.toLowerCase().includes(q) || p.display_name.toLowerCase().includes(q))
  const near = (friends.data ?? []).filter(fits)
  const list = [...near, ...(others.data ?? []).filter((p) => fits(p) && !near.some((x) => x.user_id === p.user_id))].slice(0, MAX)
  const error = friends.error ?? others.error
  const loading = !friends.data && !others.data && !error
  // pointerdown must not take the focus away from the text, or the keyboard would jump
  return (
    <div className="rise mt-2 divide-y divide-line overflow-hidden rounded-2xl bg-card2" role="listbox" aria-label="Отметить участника" onPointerDown={(e) => e.preventDefault()}>
      {list.map((p) => (
        <button key={p.user_id} role="option" aria-selected={false} className="tap-soft flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left" onClick={() => onPick(p)}>
          <Avatar person={p} size={36} />
          <span className="min-w-0"><span className="block truncate font-semibold">{personName(p)}</span><span className="block truncate text-sm text-muted">@{p.username}</span></span>
        </button>
      ))}
      {!list.length && (
        <p className="px-4 py-3 text-sm text-muted">
          {loading ? 'Загрузка…' : error ? 'Список недоступен без подключения. Имя пользователя можно ввести вручную.' : 'Участник не найден.'}
        </p>
      )}
    </div>
  )
}
