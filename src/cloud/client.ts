import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { SUPABASE_ANON_KEY, SUPABASE_URL } from './config'

let client: SupabaseClient | null = null

export const supabase = (): SupabaseClient =>
  (client ??= createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    // without a network the library would repeat for 7 seconds before telling us; the app has its own queue and buttons
    db: { retry: false },
    auth: { persistSession: true, autoRefreshToken: true, storageKey: 'gym-auth' },
  }))
