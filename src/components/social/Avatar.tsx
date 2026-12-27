import type { Person } from '../../cloud/social'
import { RemoteImage } from './RemoteImage'

export const personName = (p: Pick<Person, 'display_name' | 'username'>) => p.display_name || p.username

export function Avatar({ person, size = 44 }: { person: Pick<Person, 'display_name' | 'username' | 'avatar_path'>; size?: number }) {
  return (
    <span className="relative block shrink-0 overflow-hidden rounded-full bg-accent/14 text-accent" style={{ width: size, height: size }}>
      <span aria-hidden="true" className="flex h-full items-center justify-center font-bold" style={{ fontSize: size * 0.42 }}>
        {[...personName(person)][0]?.toUpperCase()}
      </span>
      {person.avatar_path && <RemoteImage key={person.avatar_path} bucket="avatars" path={person.avatar_path} alt="" className="absolute inset-0 bg-transparent!" />}
    </span>
  )
}
