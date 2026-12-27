// Supabase Edge Function "admin": the owner approves or rejects requests and changes roles.
// In the function settings keep "Verify JWT" ON. The login and the role are checked below in any case.
// Secrets: none, Supabase gives the keys to every function by itself.
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'method' }, 405)
  const url = Deno.env.get('SUPABASE_URL')!
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default
  const open = Deno.env.get('SUPABASE_ANON_KEY') ?? JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') ?? '{}').default
  if (!service || !open) return json({ error: 'server', message: 'У функции нет ключей' }, 500)

  // who is calling: asked with the caller's own login, not with the service key
  const caller = createClient(url, open, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false } })
  const { data: me, error: loginError } = await caller.auth.getUser()
  if (loginError || !me.user) return json({ error: 'login', message: 'Необходимо войти в аккаунт' }, 401)
  const { data: role } = await caller.rpc('my_role')
  if (role !== 'owner') return json({ error: 'forbidden', message: 'Действие доступно только владельцу' }, 403)

  let body: { action?: string; user_id?: string; role?: string }
  try {
    body = (await req.json()) ?? {}
  } catch {
    return json({ error: 'invalid', message: 'Некорректный запрос' }, 400)
  }
  const db = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } })
  const fail = (message: string) => {
    console.error(body.action, message)
    return json({ error: 'server', message: 'Сервер не смог это сделать. Повторите попытку' }, 500)
  }
  const gone = () => json({ error: 'gone', message: 'Заявка уже обработана' }, 409)

  if (body.action === 'list_requests' || body.action === 'list_members') {
    const { data, error } = await db.rpc(body.action === 'list_requests' ? 'signup_list' : 'member_list')
    return error ? fail(error.message) : json({ rows: data })
  }

  const person = String(body.user_id ?? '')
  if (!UUID.test(person)) return json({ error: 'invalid', message: 'Некорректный запрос' }, 400)
  if (body.action === 'approve') {
    const { data, error } = await db.rpc('signup_approve', { person })
    return error ? fail(error.message) : data ? json({ ok: true }) : gone()
  }
  if (body.action === 'reject') {
    // only somebody who waits and has no role: a member cannot be deleted this way
    const { data, error } = await db.rpc('signup_can_reject', { person })
    if (error) return fail(error.message)
    if (!data) return gone()
    const { error: deleteError } = await db.auth.admin.deleteUser(person)
    return deleteError ? fail(deleteError.message) : json({ ok: true })
  }
  if (body.action === 'set_role') {
    const { data, error } = await db.rpc('member_set_role', { person, new_role: String(body.role ?? '') })
    return error ? fail(error.message) : data ? json({ ok: true }) : json({ error: 'invalid', message: 'Эту роль изменить нельзя' }, 400)
  }
  return json({ error: 'invalid', message: 'Некорректный запрос' }, 400)
})
