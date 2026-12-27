import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { toCloudError, type CloudError } from '../../cloud/errors'
import { keep, mergeFirstPage, peek } from '../../cloud/remoteData'
import { PAGE_SIZE, type Post } from '../../cloud/social'
import { Button, Skeleton } from '../ui'
import { PostCard } from './PostCard'
import { Problem, StaleNote } from './states'

interface Pages {
  posts: Post[]
  end: boolean
}

/** Posts page by page. What was loaded stays in memory, so going back returns to the same place. */
export function usePosts(key: string, load: (before?: string) => Promise<Post[]>) {
  const id = `posts:${key}`
  const [, redraw] = useState(0)
  const [error, setError] = useState<CloudError | null>(null)
  const [more, setMore] = useState(false)
  const busy = useRef(false)
  const fn = useRef(load)
  fn.current = load
  const pages = peek<Pages>(id)

  const refresh = useCallback(async () => {
    try {
      const fresh = await fn.current()
      const old = peek<Pages>(id)
      const posts = mergeFirstPage(old?.posts ?? [], fresh, PAGE_SIZE)
      keep(id, { posts, end: fresh.length < PAGE_SIZE || (!!old?.end && posts.length > fresh.length) })
      setError(null)
    } catch (e) {
      setError(toCloudError(e))
    }
    redraw((n) => n + 1)
  }, [id])

  const loadMore = useCallback(async () => {
    const cur = peek<Pages>(id)
    if (busy.current || !cur || cur.end || !cur.posts.length) return
    busy.current = true
    setMore(true)
    try {
      const next = await fn.current(cur.posts[cur.posts.length - 1].created_at)
      const have = peek<Pages>(id) ?? cur
      const ids = new Set(have.posts.map((p) => p.id))
      keep(id, { posts: [...have.posts, ...next.filter((p) => !ids.has(p.id))], end: next.length < PAGE_SIZE })
      setError(null)
    } catch (e) {
      setError(toCloudError(e))
    }
    busy.current = false
    setMore(false)
  }, [id])

  useEffect(() => void refresh(), [refresh])
  return { pages, error, more, refresh, loadMore }
}

export function PostList({ list, me, empty }: { list: ReturnType<typeof usePosts>; me: string; empty: ReactNode }) {
  const { pages, error, more, refresh, loadMore } = list
  const end = useRef<HTMLDivElement>(null)
  const count = pages?.posts.length ?? 0
  // the next page is asked for a screen before the end; `count` starts the watch again after each page
  useEffect(() => {
    if (!end.current || error) return
    const io = new IntersectionObserver(([e]) => e.isIntersecting && void loadMore(), { rootMargin: '800px' })
    io.observe(end.current)
    return () => io.disconnect()
  }, [count, loadMore, error])

  if (!pages) return error ? <Problem error={error} onRetry={refresh} /> : <Skeleton heights={[280, 280]} />
  return (
    <>
      <StaleNote error={error} />
      {pages.posts.map((p) => <PostCard key={p.id} post={p} me={me} />)}
      {!count && empty}
      {more && <Skeleton heights={[280]} />}
      {error && count > 0 && !pages.end && <Button className="w-full" onClick={loadMore}>Загрузить ещё</Button>}
      <div ref={end} className="h-px" />
    </>
  )
}
