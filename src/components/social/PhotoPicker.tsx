import { useRef, useState } from 'react'
import { POST_PHOTOS_MAX } from '../../cloud/social'
import { compressPhoto, POST_PHOTO_SIDE, type Photo } from '../../lib/photo'
import { alertDialog } from '../dialog'
import { CameraIcon, CloseIcon } from '../icons'
import { IconButton } from '../ui'
import { useBlobUrl } from './useBlobUrl'

/** Up to four photos, made small right away. `onBusy` tells when they are being prepared. */
export function PhotoPicker({ photos, onChange, onBusy }: { photos: Photo[]; onChange: (f: (all: Photo[]) => Photo[]) => void; onBusy: (busy: boolean) => void }) {
  const [busy, setBusy] = useState(false)
  const file = useRef<HTMLInputElement>(null)

  const pick = async (files: File[]) => {
    if (!files.length) return
    const room = POST_PHOTOS_MAX - photos.length
    setBusy(true)
    onBusy(true)
    let failed = 0
    // one after another: several camera photos at once may not fit into the memory of a phone
    for (const f of files.slice(0, room)) {
      try {
        const p = await compressPhoto(f, POST_PHOTO_SIDE)
        onChange((all) => [...all, p])
      } catch {
        failed++
      }
    }
    setBusy(false)
    onBusy(false)
    if (failed) await alertDialog('Не все фото добавлены', `Не удалось открыть: ${failed}. Выберите другие снимки.`)
    else if (files.length > room) await alertDialog(`Не более ${POST_PHOTOS_MAX} фото`, 'Лишние не добавлены.')
  }

  return (
    <>
      {photos.length || busy ? (
        <div className="grid grid-cols-4 gap-2">
          {photos.map((p, i) => <Thumb key={i} photo={p} onRemove={() => onChange((all) => all.filter((x) => x !== p))} />)}
          {photos.length < POST_PHOTOS_MAX && (
            <button className="flex aspect-square flex-col items-center justify-center gap-1 rounded-2xl bg-card2 text-xs font-medium text-muted" disabled={busy} onClick={() => file.current?.click()}>
              <CameraIcon />{busy ? 'Обработка…' : 'Фото'}
            </button>
          )}
        </div>
      ) : (
        <button className="flex min-h-20 w-full items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-line font-medium text-muted" onClick={() => file.current?.click()}>
          <CameraIcon />Добавить фото
        </button>
      )}
      <input ref={file} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { void pick([...(e.target.files ?? [])]); e.target.value = '' }} />
    </>
  )
}

function Thumb({ photo, onRemove }: { photo: Photo; onRemove: () => void }) {
  const url = useBlobUrl(photo)
  return (
    <div className="rise relative aspect-square">
      {url && <img src={url} alt="" className="h-full w-full rounded-2xl object-cover" />}
      <IconButton label="Убрать фото" className="absolute -top-2 -right-2 h-9! w-9! bg-card text-fg shadow-soft" onClick={onRemove}><CloseIcon size={16} /></IconButton>
    </div>
  )
}
