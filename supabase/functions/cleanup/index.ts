// Supabase Edge Function "cleanup": deletes posts older than the retention time together with their photos.
// Called every night by supabase/cleanup_cron.sql. In the function settings switch "Verify JWT" OFF:
// the caller is checked below by a password that only the database knows.
// No secrets to add: Supabase gives SUPABASE_URL and the service key to every function by itself.
import { createClient } from 'npm:@supabase/supabase-js@2'

const PAGE = 100
const MAX_ROUNDS = 20 // the rest waits for the next night

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default
  if (!key) return json({ error: 'no service key' }, 500)
  const db = createClient(Deno.env.get('SUPABASE_URL')!, key, { auth: { persistSession: false } })

  const { data: allowed, error: checkError } = await db.rpc('cleanup_secret_ok', { candidate: req.headers.get('x-cleanup-secret') ?? '' })
  if (checkError) return json({ error: checkError.message }, 500)
  if (!allowed) return json({ error: 'forbidden' }, 403)

  const done = { posts: 0, photos: 0 }
  // files go through the Storage API: deleting rows from storage.objects would leave the files themselves behind
  const removeFiles = async (paths: string[]) => {
    if (!paths.length) return
    const { data, error } = await db.storage.from('posts').remove(paths)
    if (error) throw new Error(`storage: ${error.message}`)
    done.photos += data.length
  }

  try {
    for (let i = 0; i < MAX_ROUNDS; i++) {
      const { data, error } = await db.rpc('expired_posts', { max_rows: PAGE })
      if (error) throw new Error(error.message)
      const posts = data as { id: string; photo_paths: string[] }[]
      if (!posts.length) break
      // photos first: if that fails, the post stays and is tried again the next night
      await removeFiles(posts.flatMap((p) => p.photo_paths))
      const { error: delError } = await db.from('posts').delete().in('id', posts.map((p) => p.id))
      if (delError) throw new Error(delError.message)
      done.posts += posts.length
    }
    for (let i = 0; i < MAX_ROUNDS; i++) {
      const { data, error } = await db.rpc('orphan_photos', { max_rows: PAGE })
      if (error) throw new Error(error.message)
      const names = (data as { name: string }[]).map((x) => x.name)
      if (!names.length) break
      const before = done.photos
      await removeFiles(names)
      if (done.photos === before) break // nothing could be removed, do not spin
    }
  } catch (e) {
    return json({ error: (e as Error).message, ...done }, 500)
  }
  return json(done)
})
