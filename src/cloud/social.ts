import { parseSummary, type PostSummary } from '../lib/postSummary'
import { parseHistory, parseOverview, type History, type Overview } from '../lib/training'
import { photoExt, type Photo } from '../lib/photo'
import { supabase } from './client'
import { CloudError, toCloudError } from './errors'
import type { PostServer } from './outbox'
import type { Role } from './sync'

/** How long posts live. The same number is post_retention_days() in supabase/social.sql (a test compares them). */
export const POST_RETENTION_DAYS = 30
export const POST_PHOTOS_MAX = 4
export const PAGE_SIZE = 10

export interface Person {
  user_id: string
  username: string
  display_name: string
  avatar_path: string | null
}
export interface Profile extends Person {
  bio: string
  is_private: boolean
}
export type ProfileInput = Omit<Profile, 'user_id'>

export interface Post extends Person {
  id: string
  started_at: string
  duration_min: number
  title: string
  notes: string
  summary: PostSummary
  photo_paths: string[]
  created_at: string
  /** missing until social.sql is run again */
  visibility?: 'all' | 'followers'
  like_count: number
  comment_count: number
  liked: boolean
  /** when this copy was loaded; a tap on the heart after that wins */
  loaded_at: number
}
export interface Comment extends Person {
  id: string
  text: string
  created_at: string
}
export interface ProfileStats {
  followers: number
  following: number
  /** null when the posts are hidden from me */
  workouts: number | null
  volume: number | null
}
export type FollowStatus = 'none' | 'pending' | 'accepted'

const PERSON = 'user_id,username,display_name,avatar_path'

/**
 * Every request to the server goes through here: errors become CloudError,
 * and nothing hangs forever when the gym has one bar of signal.
 */
export async function call<T>(request: () => PromiseLike<{ data: unknown; error: unknown }>, timeout = 15000): Promise<T> {
  // without this an expired login would first try to renew itself for half a minute
  if (navigator.onLine === false) throw new CloudError('offline', 'Нет подключения к интернету')
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_, no) => {
    timer = setTimeout(() => no(new CloudError('offline', 'Сервер временно не отвечает')), timeout)
  })
  const work = async () => {
    const { data: auth, error: authError } = await supabase().auth.getSession()
    if (authError) throw authError
    if (!auth.session) throw new CloudError('login', 'Требуется повторный вход')
    const { data, error } = await request()
    if (error) throw error
    return data as T
  }
  try {
    return await Promise.race([work(), late])
  } catch (e) {
    throw toCloudError(e)
  } finally {
    clearTimeout(timer)
  }
}

const from = (table: string) => supabase().from(table)
const toPost = (row: Post): Post => ({ ...row, summary: parseSummary(row.summary), loaded_at: Date.now() })

// ---------- account ----------
export interface MyAccess {
  role: Role | null
  /** my own request to join, when there is one */
  request: 'pending' | 'approved' | null
  /** the login itself is gone: the owner rejected the request */
  deleted?: boolean
}
export async function getMyAccess(me: string): Promise<MyAccess> {
  const role = await call<Role | null>(() => supabase().rpc('my_role'))
  if (role) return { role, request: null }
  try {
    const row = await call<{ status: 'pending' | 'approved' } | null>(() => from('signup_requests').select('status').eq('user_id', me).maybeSingle())
    if (row) return { role: null, request: row.status }
  } catch (e) {
    if (toCloudError(e).kind !== 'setup') throw e // logins made by hand, before registration.sql
  }
  const { error } = await supabase().auth.getUser()
  return { role: null, request: null, deleted: !!error && [401, 403, 404].includes(error.status ?? 0) }
}
export const countRequests = async () => (await call<unknown[]>(() => from('signup_requests').select('user_id').eq('status', 'pending').limit(100))).length

// ---------- profiles ----------
export const getProfile = (id: string) => call<Profile | null>(() => from('profiles').select(`${PERSON},bio,is_private`).eq('user_id', id).maybeSingle())
export const createProfile = (p: ProfileInput) => call<null>(() => from('profiles').insert(p))
export const updateProfile = (me: string, p: ProfileInput) => call<null>(() => from('profiles').update(p).eq('user_id', me))
export const getStats = async (id: string) => (await call<ProfileStats[]>(() => supabase().rpc('profile_stats', { target: id })))[0]

// ---------- training history (null = the person does not show it) ----------
export const getOverview = async (id: string): Promise<Overview | null> => {
  const row = await call<{ overview: unknown } | null>(() => from('training').select('overview').eq('user_id', id).maybeSingle())
  return row && parseOverview(row.overview)
}
export const getHistory = async (id: string): Promise<History | null> => {
  const row = await call<{ history: unknown } | null>(() => from('training').select('history').eq('user_id', id).maybeSingle())
  return row && parseHistory(row.history)
}
export const saveTraining = (me: string, t: { overview: Overview; history: History }) => call<null>(() => from('training').upsert({ user_id: me, ...t }), 40000)
export const deleteTraining = (me: string) => call<null>(() => from('training').delete().eq('user_id', me))

/** Search by nickname; an empty text gives everybody (the circle is small). */
export const searchPeople = (text: string) =>
  call<Person[]>(() => from('profiles').select(PERSON).ilike('username', `%${likePattern(text)}%`).order('username').limit(30))
/** Exact name from a mention, any letter case */
export const findPerson = (username: string) => call<Person | null>(() => from('profiles').select(PERSON).ilike('username', likePattern(username)).maybeSingle())
/** Nicknames may contain "_", which means "any letter" in a search pattern */
export const likePattern = (text: string) => text.trim().replace(/^@/, '').replace(/[\\%_]/g, '\\$&')

// ---------- follows ----------
interface FollowRow {
  follower_id: string
  followee_id: string
  follower_username: string
  follower_name: string
  follower_avatar: string | null
  followee_username: string
  followee_name: string
  followee_avatar: string | null
}
const follower = (r: FollowRow): Person => ({ user_id: r.follower_id, username: r.follower_username, display_name: r.follower_name, avatar_path: r.follower_avatar })
const followee = (r: FollowRow): Person => ({ user_id: r.followee_id, username: r.followee_username, display_name: r.followee_name, avatar_path: r.followee_avatar })

export async function followStatus(me: string, id: string): Promise<FollowStatus> {
  const row = await call<{ status: FollowStatus } | null>(() => from('follows').select('status').eq('follower_id', me).eq('followee_id', id).maybeSingle())
  return row?.status ?? 'none'
}
/** The server decides whether it is a request or a follow at once. */
export const follow = (me: string, id: string) =>
  call<null>(() => from('follows').insert({ follower_id: me, followee_id: id })).catch((e: CloudError) => {
    if (e.kind !== 'taken') throw e
  })
const endFollow = (followerId: string, followeeId: string) => call<null>(() => from('follows').delete().eq('follower_id', followerId).eq('followee_id', followeeId))
export const unfollow = (me: string, id: string) => endFollow(me, id)
export const removeFollower = (me: string, id: string) => endFollow(id, me)
export const acceptFollower = (me: string, id: string) => call<null>(() => from('follows').update({ status: 'accepted' }).eq('follower_id', id).eq('followee_id', me))
export const getRequests = async (me: string) =>
  (await call<FollowRow[]>(() => from('follow_cards').select('*').eq('followee_id', me).eq('status', 'pending').order('created_at', { ascending: false }).limit(100))).map(follower)
export const getFollowers = async (id: string) =>
  (await call<FollowRow[]>(() => from('follow_cards').select('*').eq('followee_id', id).eq('status', 'accepted').order('created_at', { ascending: false }).limit(200))).map(follower)
export const getFollowing = async (id: string) =>
  (await call<FollowRow[]>(() => from('follow_cards').select('*').eq('follower_id', id).eq('status', 'accepted').order('created_at', { ascending: false }).limit(200))).map(followee)

// ---------- posts ----------
/** One page, newest first. `before` is created_at of the last post on the screen. */
async function postPage(filter: { feed: true } | { user: string }, before?: string): Promise<Post[]> {
  const rows = await call<Post[]>(() => {
    let q = from('post_cards').select('*').order('created_at', { ascending: false }).limit(PAGE_SIZE)
    q = 'user' in filter ? q.eq('user_id', filter.user) : q.eq('in_feed', true)
    return before ? q.lt('created_at', before) : q
  })
  return rows.map(toPost)
}
export const getFeed = (before?: string) => postPage({ feed: true }, before)
export const getUserPosts = (user: string, before?: string) => postPage({ user }, before)
export async function getPost(id: string): Promise<Post | null> {
  const row = await call<Post | null>(() => from('post_cards').select('*').eq('id', id).maybeSingle())
  return row && toPost(row)
}
export async function deletePost(p: Pick<Post, 'id' | 'photo_paths'>) {
  await call<null>(() => from('posts').delete().eq('id', p.id))
  // if this fails, the nightly cleanup finds photos without a post
  if (p.photo_paths.length) await call(() => supabase().storage.from('posts').remove(p.photo_paths)).catch(() => undefined)
}

export const setLike = (me: string, postId: string, on: boolean) =>
  call<null>(() => (on ? from('likes').insert({ post_id: postId, user_id: me }) : from('likes').delete().eq('post_id', postId).eq('user_id', me))).catch((e: CloudError) => {
    if (e.kind !== 'taken') throw e
  })
export const getComments = (postId: string) => call<Comment[]>(() => from('comment_cards').select(`id,text,created_at,${PERSON}`).eq('post_id', postId).order('created_at').limit(200))
export const addComment = (me: string, postId: string, text: string) => call<null>(() => from('comments').insert({ post_id: postId, user_id: me, text }))
export const deleteComment = (id: string) => call<null>(() => from('comments').delete().eq('id', id))

// ---------- files ----------
export type Bucket = 'posts' | 'avatars'
const upload = (bucket: Bucket, path: string, p: Photo) =>
  call(() => supabase().storage.from(bucket).upload(path, new Blob([p.data], { type: p.type }), { contentType: p.type, cacheControl: '31536000' }), 60000)

export async function uploadAvatar(me: string, p: Photo): Promise<string> {
  // a new name every time, so that no phone shows the old picture from its cache
  const path = `${me}/${crypto.randomUUID()}.${photoExt(p)}`
  await upload('avatars', path, p)
  return path
}
export const removeAvatar = (path: string) => call(() => supabase().storage.from('avatars').remove([path])).catch(() => undefined)

export const postServer: PostServer = {
  uploadPhoto: async (path, p) => void (await upload('posts', path, p)),
  insertPost: async (post) => void (await call(() => from('posts').insert(post))),
}

// Files are private and open only by temporary links. Links asked for at the same moment go in one request.
const LINK_SECONDS = 3600
const links = new Map<string, { url: string; until: number }>()
let waiting: { bucket: Bucket; path: string; ok: (url: string | null) => void }[] = []

export const cachedLink = (bucket: Bucket, path: string) => {
  const l = links.get(`${bucket}/${path}`)
  return l && l.until > Date.now() ? l.url : null
}
export function fileLink(bucket: Bucket, path: string): Promise<string | null> {
  const have = cachedLink(bucket, path)
  if (have) return Promise.resolve(have)
  return new Promise((ok) => {
    if (waiting.push({ bucket, path, ok }) === 1) setTimeout(askLinks, 20)
  })
}
async function askLinks() {
  const batch = waiting
  waiting = []
  for (const bucket of ['posts', 'avatars'] as const) {
    const items = batch.filter((x) => x.bucket === bucket)
    if (!items.length) continue
    const paths = [...new Set(items.map((x) => x.path))]
    const got = await call<{ path: string | null; signedUrl: string }[]>(() => supabase().storage.from(bucket).createSignedUrls(paths, LINK_SECONDS)).catch(() => [])
    for (const g of got) if (g.path && g.signedUrl) links.set(`${bucket}/${g.path}`, { url: g.signedUrl, until: Date.now() + (LINK_SECONDS - 600) * 1000 })
    for (const x of items) x.ok(cachedLink(bucket, x.path))
  }
}
export const forgetLinks = () => links.clear()
