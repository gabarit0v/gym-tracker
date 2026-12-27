// Supabase Edge Function "register": a new person asks for an account, the owner approves it later.
// In the function settings switch "Verify JWT" OFF: whoever registers has no login yet.
// "Allow new users to sign up" in Authentication stays OFF: this function is the only door, and it has limits.
// Secrets: none required. RESEND_API_KEY + OWNER_EMAIL (optional): an email to the owner about a new request.
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

// The email is never mentioned here: the answer must not tell whether it is already registered.
const REFUSED = {
  invalid: 'Проверьте почту, имя пользователя и пароль',
  taken: 'Это имя пользователя уже занято, выберите другое',
  limit: 'Слишком много попыток. Повторите попытку через час',
  full: 'Слишком много заявок ожидают рассмотрения. Повторите попытку позже',
  password: 'Пароль слишком простой, выберите другой',
  server: 'Не удалось отправить заявку. Повторите попытку позже',
}
const refuse = (error: keyof typeof REFUSED, status: number) => json({ error, message: REFUSED[error] }, status)

/** A keyed hash: from the database alone nobody can find out the address or the email. */
async function hash(secret: string, text: string) {
  const utf8 = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', utf8.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', key, utf8.encode(text)))].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** Cloudflare in front of Supabase writes cf-connecting-ip itself; the first part of x-forwarded-for can be invented by the caller. */
const address = (h: Headers) => h.get('cf-connecting-ip') ?? h.get('x-forwarded-for')?.split(',').at(-1)?.trim() ?? 'unknown'

async function tellOwner(username: string, name: string) {
  const key = Deno.env.get('RESEND_API_KEY')
  const to = Deno.env.get('OWNER_EMAIL')
  if (!key || !to) return
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: 'Hevy Pro <onboarding@resend.dev>',
        to: [to],
        subject: 'Hevy Pro: новая заявка',
        text: `Новая заявка: @${username}${name ? ` (${name})` : ''}.\n\nОдобрить или отклонить: Профиль → Настройки → Администрирование → Заявки.`,
      }),
      signal: AbortSignal.timeout(5000),
    })
    if (!res.ok) console.error('resend', res.status)
  } catch (e) {
    console.error('resend', (e as Error).message)
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'method' }, 405)
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default
  if (!service) return refuse('server', 500)

  const raw = await req.text()
  let body: Record<string, unknown> = {}
  try {
    if (raw.length <= 2000) body = JSON.parse(raw) ?? {}
  } catch {
    // stays empty and is refused below
  }
  const text = (k: string) => (typeof body[k] === 'string' ? (body[k] as string) : '')
  const email = text('email').trim().toLowerCase()
  const password = text('password')
  const username = text('username').trim()
  const name = text('name').trim()
  if (
    !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254 ||
    password.length < 8 || new TextEncoder().encode(password).length > 72 ||
    !/^[A-Za-z0-9_.]{3,20}$/.test(username) || name.length > 40
  ) return refuse('invalid', 400)

  const db = createClient(Deno.env.get('SUPABASE_URL')!, service, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data: verdict, error: startError } = await db.rpc('signup_start', {
    ip_key: await hash(service, address(req.headers)),
    email_key: await hash(service, email),
    wanted: username,
  })
  if (startError) {
    console.error('signup_start', startError.message)
    return refuse('server', 500)
  }
  if (verdict === 'limit') return refuse('limit', 429)
  if (verdict === 'full') return refuse('full', 429)
  if (verdict !== 'ok') return refuse('taken', 409)

  const { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true })
  if (error || !data.user) {
    // the same answer as for a new email
    if (error?.code === 'email_exists' || error?.code === 'user_already_exists') return json({ ok: true })
    if (error?.code === 'weak_password') return refuse('password', 400)
    console.error('createUser', error?.code)
    return refuse('server', 500)
  }
  const { error: saveError } = await db.rpc('signup_save', { person: data.user.id, nick: username, name })
  if (saveError) {
    // a login without a request would hang forever: take it back
    await db.auth.admin.deleteUser(data.user.id)
    return saveError.code === '23505' ? refuse('taken', 409) : refuse('server', 500)
  }
  await tellOwner(username, name)
  return json({ ok: true })
})
