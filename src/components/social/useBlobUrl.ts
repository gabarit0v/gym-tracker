import { useEffect, useState } from 'react'
import type { Photo } from '../../lib/photo'

/** Address of a photo that is still only on this phone. Freed when it is no longer shown. */
export function useBlobUrl(photo: Photo | null): string | null {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!photo) return setUrl(null)
    const u = URL.createObjectURL(new Blob([photo.data], { type: photo.type }))
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [photo])
  return url
}
