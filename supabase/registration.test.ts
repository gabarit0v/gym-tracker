import { beforeAll, describe, expect, it } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { openTestDb, sql } from './testdb'

let db: PGlite
const rows = async <T = Record<string, unknown>>(q: string, p?: unknown[]) => (await db.query<T>(q, p)).rows
const check = () => db.exec(sql('./registration_check.sql')).then(() => 'did not finish', (e: Error) => e.message)

beforeAll(async () => {
  db = await openTestDb()
  for (let i = 0; i < 2; i++) for (const f of ['./schema.sql', './social.sql', './registration.sql', './backups.sql']) await db.exec(sql(f))
}, 60000)

describe('registration.sql and backups.sql', () => {
  it('every access rule holds', async () => {
    expect(await check()).toContain('ВСЁ ХОРОШО')
    expect(await rows('select 1 from auth.users union all select 1 from public.backups')).toEqual([])
  })
  it('the check notices a broken rule', async () => {
    await db.exec(`create policy "oops" on public.signup_requests for select to authenticated using (true)`)
    expect(await check()).toMatch(/ПРОБЛЕМА[\s\S]*участник не видит заявки/)
    await db.exec(`drop policy "oops" on public.signup_requests`)
    await db.exec(`create policy "oops" on public.backups for select to authenticated using (true)`)
    expect(await check()).toMatch(/ПРОБЛЕМА[\s\S]*чужой бэкап не виден/)
    await db.exec(`drop policy "oops" on public.backups`)
    expect(await check()).toContain('ВСЁ ХОРОШО')
  })
  it('running the social rules again afterwards breaks nothing', async () => {
    await db.exec(sql('./social.sql'))
    expect(await check()).toContain('ВСЁ ХОРОШО')
  })
})
