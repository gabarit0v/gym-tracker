// Supabase Edge Function "ai": proxies chat to Gemini with a server-side key.
// Secrets: GEMINI_API_KEY (required), GEMINI_MODEL (optional).
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'method' }, 405)

  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  })
  const { data: userData, error: userErr } = await supabase.auth.getUser()
  if (userErr || !userData.user) return json({ error: 'Необходимо войти в аккаунт' }, 401)
  const { data: role } = await supabase.rpc('my_role')
  // the key belongs to the owner: members bring their own
  if (role !== 'owner' && role !== 'admin') return json({ error: 'ИИ на сервере доступен только владельцу и администратору' }, 403)

  const key = Deno.env.get('GEMINI_API_KEY')
  if (!key) return json({ error: 'На сервере не задан GEMINI_API_KEY' }, 500)
  const model = Deno.env.get('GEMINI_MODEL') ?? 'gemini-3.5-flash-lite'

  let payload: { system?: string; messages?: { role: string; text: string }[] }
  try { payload = await req.json() } catch { return json({ error: 'bad json' }, 400) }
  const messages = (payload.messages ?? []).slice(-30)
  if (!messages.length) return json({ error: 'empty' }, 400)

  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: String(payload.system ?? '').slice(0, 60000) }] },
      contents: messages.map((m) => ({
        role: m.role === 'assistant' || m.role === 'model' ? 'model' : 'user',
        parts: [{ text: String(m.text).slice(0, 8000) }],
      })),
    }),
  })
  if (!res.ok) return json({ error: `Gemini ${res.status}` }, 502)
  const data = await res.json()
  const text = data?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? '').join('') ?? ''
  return json({ text })
})
