import { useState } from 'react'
import { setLike, type Post } from '../../cloud/social'
import { bestSet, setText } from '../../lib/postSummary'
import { fmtAgo, fmtDuration } from '../../lib/dates'
import { plural } from '../../lib/plural'
import { haptic } from '../../lib/motion'
import { go } from '../../router'
import { Card, tons } from '../ui'
import { CommentIcon, HeartFullIcon, HeartIcon, TrophyIcon, UserIcon } from '../icons'
import { getCloud } from '../../cloud/cloud'
import { isMentioned } from '../../lib/mentions'
import { Avatar, personName } from './Avatar'
import { MentionText } from './Mentions'
import { RemoteImage } from './RemoteImage'

/** Author line. Tapping it opens the profile. */
export function PostAuthor({ post }: { post: Post }) {
  return (
    <button className="tap-soft flex min-h-12 w-full items-center gap-3 text-left" onClick={() => go(`/u/${post.user_id}`)}>
      <Avatar person={post} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{personName(post)}</span>
        <span className="block truncate text-sm text-muted">@{post.username} · {fmtAgo(Date.parse(post.created_at))}{post.visibility === 'followers' ? ' · для подписчиков' : ''}</span>
      </span>
    </button>
  )
}

/** Somebody trained with me and said so */
export function MentionedNote({ post }: { post: Post }) {
  const me = getCloud().profile
  if (!me || post.user_id === me.user_id || !isMentioned(post.notes, me.username)) return null
  return <p className="flex w-fit items-center gap-1.5 rounded-full bg-accent/14 px-3 py-1 text-sm font-semibold text-accent"><UserIcon size={16} />Вас отметили</p>
}

export function PostNumbers({ post }: { post: Post }) {
  const { summary: s } = post
  const items: [string, string][] = [
    ...(post.duration_min ? [['Время', fmtDuration(post.duration_min * 60000)] as [string, string]] : []),
    ['Тоннаж', tons(s.volume)],
    ['Подходы', String(s.sets)],
  ]
  return (
    <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
      {items.map(([label, value]) => (
        <p key={label}><span className="block text-xs text-muted">{label}</span><span className="text-lg font-bold tracking-tight tabular-nums">{value}</span></p>
      ))}
      {s.records.length > 0 && (
        <p className="flex items-center gap-1.5 rounded-full bg-accent/14 px-3 py-1 text-sm font-semibold text-accent">
          <TrophyIcon size={16} />{s.records.length} {plural(s.records.length, 'рекорд', 'рекорда', 'рекордов')}
        </p>
      )}
    </div>
  )
}

/** One photo fills the width, several are swiped sideways. */
export function PostPhotos({ post, onOpen }: { post: Post; onOpen?: (i: number) => void }) {
  const n = post.photo_paths.length
  if (!n) return null
  return (
    <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-2 overflow-x-auto px-4">
      {post.photo_paths.map((path, i) => (
        <button key={path} className={`tap-soft shrink-0 snap-center ${n === 1 ? 'w-full' : 'w-[85%]'}`} aria-label={`Фото ${i + 1} из ${n}`} onClick={() => (onOpen ? onOpen(i) : go(`/post/${post.id}`))}>
          <RemoteImage bucket="posts" path={path} alt="" className="aspect-4/3 rounded-2xl" />
        </button>
      ))}
    </div>
  )
}

// likes tapped on one screen must look the same on another one that was loaded earlier
const tapped = new Map<string, { liked: boolean; count: number; at: number }>()

export function PostActions({ post, me, onComments }: { post: Post; me: string; onComments: () => void }) {
  const [, redraw] = useState(0)
  const mine = tapped.get(post.id)
  // numbers loaded after the tap already include it
  const { liked, count } = mine && mine.at > post.loaded_at ? mine : { liked: post.liked, count: post.like_count }

  const toggle = async () => {
    const next = { liked: !liked, count: count + (liked ? -1 : 1), at: Date.now() }
    haptic()
    tapped.set(post.id, next)
    redraw((n) => n + 1)
    try {
      await setLike(me, post.id, next.liked)
    } catch {
      // the server did not take it: show the truth again
      if (tapped.get(post.id) === next) tapped.delete(post.id)
      redraw((n) => n + 1)
    }
  }
  return (
    <div className="-mx-2 -mb-2 flex gap-1 text-muted">
      <button aria-pressed={liked} aria-label={`Нравится: ${count}`} className={`flex min-h-12 items-center gap-2 rounded-full px-3 font-semibold tabular-nums ${liked ? 'text-accent' : ''}`} onClick={toggle}>
        <span key={String(liked)} className={liked && mine?.liked ? 'beat' : ''}>{liked ? <HeartFullIcon /> : <HeartIcon />}</span>{count}
      </button>
      <button aria-label={`Комментарии: ${post.comment_count}`} className="flex min-h-12 items-center gap-2 rounded-full px-3 font-semibold tabular-nums" onClick={onComments}>
        <CommentIcon />{post.comment_count}
      </button>
    </div>
  )
}

/** A workout in the feed: the main things at a glance, the rest one tap away */
export function PostCard({ post, me }: { post: Post; me: string }) {
  const open = () => go(`/post/${post.id}`)
  const { exercises } = post.summary
  return (
    <Card className="space-y-3">
      <PostAuthor post={post} />
      <MentionedNote post={post} />
      <div className="tap-soft space-y-3" onClick={open}>
        <div>
          <button className="no-press block w-full text-left text-xl leading-snug font-bold tracking-tight break-words">{post.title}</button>
          {/* not inside the button: names in the text are buttons themselves */}
          {post.notes && <p className="line-clamp-3 break-words whitespace-pre-wrap text-muted"><MentionText text={post.notes} /></p>}
        </div>
        <PostNumbers post={post} />
      </div>
      <PostPhotos post={post} />
      {exercises.length > 0 && (
        <button className="tap-soft no-press block w-full space-y-1.5 rounded-2xl bg-card2 px-4 py-3 text-left" onClick={open}>
          {exercises.slice(0, 3).map((e, i) => {
            const best = bestSet(e.sets)
            return (
              <span key={i} className="flex justify-between gap-3 text-sm">
                <span className="min-w-0 truncate">{e.sets.length} × {e.name}</span>
                {best && <span className="shrink-0 text-muted tabular-nums">{setText(best)}</span>}
              </span>
            )
          })}
          {exercises.length > 3 && <span className="block text-sm font-medium text-accent">Ещё {exercises.length - 3} {plural(exercises.length - 3, 'упражнение', 'упражнения', 'упражнений')}</span>}
        </button>
      )}
      <PostActions post={post} me={me} onComments={open} />
    </Card>
  )
}
