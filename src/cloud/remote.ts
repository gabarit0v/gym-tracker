import { supabase } from './client'
import type { Remote, RemoteExercise } from './sync'

const TABLE = 'shared_exercises'

export const supabaseRemote: Remote = {
  async list() {
    const { data, error } = await supabase().from(TABLE).select('*').order('name')
    if (error) throw new Error(error.message)
    return data as RemoteExercise[]
  },
  async insert(e) {
    const { data, error } = await supabase().from(TABLE).insert(e).select().single()
    if (error) throw new Error(error.message)
    return data as RemoteExercise
  },
  async update(id, patch) {
    const { error } = await supabase().from(TABLE).update(patch).eq('id', id)
    if (error) throw new Error(error.message)
  },
  async remove(id) {
    const { error } = await supabase().from(TABLE).delete().eq('id', id)
    if (error) throw new Error(error.message)
  },
}
