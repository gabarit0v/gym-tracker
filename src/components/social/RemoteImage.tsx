import { useEffect, useState } from 'react'
import { cachedLink, fileLink, type Bucket } from '../../cloud/social'

interface Props {
  bucket: Bucket
  path: string
  alt: string
  className?: string
  fit?: 'cover' | 'contain'
}

/** A private file from the server. Until it arrives (or without a network) a quiet box of the same size stays in place. */
export function RemoteImage({ className = '', ...p }: Props) {
  // key: another file starts from scratch
  return <span className={`block overflow-hidden bg-card2 ${className}`}><Picture key={p.path} {...p} /></span>
}

function Picture({ bucket, path, alt, fit = 'cover' }: Omit<Props, 'className'>) {
  const [url, setUrl] = useState(() => cachedLink(bucket, path))
  const [shown, setShown] = useState(false)
  useEffect(() => {
    let live = true
    void fileLink(bucket, path).then((u) => live && setUrl(u))
    return () => {
      live = false
    }
  }, [bucket, path])
  if (!url) return null
  return (
    <img
      // a picture from the browser cache may be ready before React listens to onLoad
      ref={(el) => void (el?.complete && el.naturalWidth && setShown(true))}
      src={url}
      alt={alt}
      loading="lazy"
      decoding="async"
      draggable={false}
      onLoad={() => setShown(true)}
      onError={() => setUrl(null)}
      className={`t-spring h-full w-full ${fit === 'cover' ? 'object-cover' : 'object-contain'} ${shown ? 'opacity-100' : 'opacity-0'}`}
    />
  )
}
