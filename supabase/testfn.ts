// Runs an Edge Function inside the tests: the real source, with a stand-in for Deno and for the Supabase client
// that works on the local test database.
import { stripTypeScriptTypes } from 'node:module'
import type { PGlite } from '@electric-sql/pglite'
import { sql } from './testdb'

type Handler = (req: Request) => Promise<Response>
const SERVICE = 'service-key-for-tests'

/** passwords of the test people, by email */
export const passwords = new Map<string, string>()

const asRole = <T>(db: PGlite, role: string, uid: string | null, q: string, p: unknown[] = []) =>
  db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid, role })])
    await tx.exec(`set local role ${role}`)
    return (await tx.query<T>(q, p)).rows
  })

export function loadFunction(db: PGlite, name: string, env: Record<string, string> = {}): Handler {
  const vars: Record<string, string> = { SUPABASE_URL: 'http://test', SUPABASE_SERVICE_ROLE_KEY: SERVICE, SUPABASE_ANON_KEY: 'anon', ...env }
  const createClient = (_url: string, key: string, o?: { global?: { headers?: { Authorization?: string } } }) => {
    // in the tests a login is simply "Bearer <user id>"
    const uid = o?.global?.headers?.Authorization?.replace('Bearer ', '') || null
    const role = key === SERVICE ? 'service_role' : uid ? 'authenticated' : 'anon'
    const failed = (e: unknown) => ({ data: null, error: { code: (e as { code?: string }).code, message: (e as Error).message } })
    return {
      rpc: async (fn: string, args: Record<string, unknown> = {}) => {
        try {
          const ks = Object.keys(args)
          const rows = await asRole<Record<string, unknown>>(db, role, uid, `select * from public.${fn}(${ks.map((k, i) => `${k} => $${i + 1}`)})`, Object.values(args))
          return { data: rows.length === 1 && Object.keys(rows[0]).join() === fn ? rows[0][fn] : rows, error: null }
        } catch (e) {
          return failed(e)
        }
      },
      auth: {
        getUser: async () => {
          const [user] = uid ? (await db.query<{ id: string }>('select id from auth.users where id::text = $1', [uid])).rows : []
          return user ? { data: { user }, error: null } : { data: { user: null }, error: { message: 'bad token' } }
        },
        admin: {
          createUser: async (u: { email: string; password: string; email_confirm: boolean }) => {
            if (role !== 'service_role' || !u.email_confirm) return failed(new Error('not allowed'))
            try {
              const [user] = (await db.query<{ id: string }>('insert into auth.users (email) values ($1) returning id', [u.email])).rows
              passwords.set(u.email, u.password)
              return { data: { user }, error: null }
            } catch {
              return { data: { user: null }, error: { code: 'email_exists', message: 'exists' } }
            }
          },
          deleteUser: async (id: string) => {
            if (role !== 'service_role') return failed(new Error('not allowed'))
            await db.query('delete from auth.users where id = $1', [id])
            return { data: {}, error: null }
          },
        },
      },
    }
  }
  let handler: Handler | undefined
  const Deno = { env: { get: (k: string) => vars[k] }, serve: (h: Handler) => void (handler = h) }
  const code = stripTypeScriptTypes(sql(`./functions/${name}/index.ts`)).replace(/^import .*$/gm, '')
  new Function('Deno', 'createClient', code)(Deno, createClient)
  return handler!
}
