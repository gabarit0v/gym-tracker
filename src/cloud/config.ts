// Public values of the Supabase project (the anon key is public by design:
// access is protected by Row Level Security and by disabled sign-ups).
// Leave empty to run the app fully offline without the cloud features.
export const SUPABASE_URL = ''
export const SUPABASE_ANON_KEY = ''

export const cloudEnabled = !!SUPABASE_URL && !!SUPABASE_ANON_KEY
