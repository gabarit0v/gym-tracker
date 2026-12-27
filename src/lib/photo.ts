export interface Photo {
  data: ArrayBuffer
  type: 'image/webp' | 'image/jpeg'
}
export const photoExt = (p: Pick<Photo, 'type'>) => (p.type === 'image/webp' ? 'webp' : 'jpg')

export const POST_PHOTO_SIDE = 1080
export const AVATAR_SIDE = 256

/** Size after shrinking so that the longest side fits. Small pictures are never enlarged. */
export function fitSize(w: number, h: number, max: number): { w: number; h: number } {
  const k = Math.min(1, max / Math.max(w, h))
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) }
}

/** The centered square of a picture, for avatars */
export function cropSquare(w: number, h: number): { x: number; y: number; side: number } {
  const side = Math.min(w, h)
  return { x: Math.floor((w - side) / 2), y: Math.floor((h - side) / 2), side }
}

/**
 * WebP where the browser can make it, JPEG otherwise. A browser that cannot make WebP does not fail:
 * it silently returns a heavy PNG (Safari), so the type of the result has to be checked.
 */
export async function encode(toBlob: (type: string, quality: number) => Promise<Blob | null>, quality = 0.8): Promise<Photo> {
  for (const type of ['image/webp', 'image/jpeg'] as const) {
    const blob = await toBlob(type, quality)
    if (blob?.type === type) return { data: await blob.arrayBuffer(), type }
  }
  throw new Error('Не удалось обработать фото')
}

/**
 * Shrinks a photo on the phone before it is sent. The picture is drawn again pixel by pixel,
 * so everything hidden in the file (place where it was taken, phone model) stays behind.
 */
export async function compressPhoto(file: Blob, max: number, square = false): Promise<Photo> {
  let img: ImageBitmap
  try {
    // from-image: respect the rotation saved by the camera, it is lost together with the other hidden data
    img = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw new Error('Этот файл не удалось открыть как фото')
  }
  const src = square ? cropSquare(img.width, img.height) : { x: 0, y: 0, side: 0 }
  const [sw, sh] = square ? [src.side, src.side] : [img.width, img.height]
  const { w, h } = fitSize(sw, sh, max)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const g = canvas.getContext('2d')!
  g.imageSmoothingQuality = 'high'
  g.fillStyle = 'white' // JPEG has no transparency, it would turn black
  g.fillRect(0, 0, w, h)
  g.drawImage(img, src.x, src.y, sw, sh, 0, 0, w, h)
  img.close()
  try {
    return await encode((type, q) => new Promise((r) => canvas.toBlob(r, type, q)))
  } finally {
    canvas.width = canvas.height = 0 // iPhone frees the memory of big canvases late
  }
}
