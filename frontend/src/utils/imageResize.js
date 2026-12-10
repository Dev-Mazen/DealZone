/**
 * Shrinks a photo in the browser before upload (phone photos are several MB). Drawing to a canvas also turns the
 * picture upright and drops its EXIF/GPS data. The server re-encodes every photo again, so this is only about size.
 * If the browser can't do it, the original file is sent as it is.
 */
export const MAX_SIDE = 1600
export const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp']
export const ACCEPT_ATTR = 'image/jpeg,image/png,image/webp'
const SKIP_BELOW_BYTES = 300 * 1024

export const isAcceptedImage = (file) => Boolean(file) && ACCEPTED_TYPES.includes(file.type)

export async function shrinkImage(file, { maxSide = MAX_SIDE, quality = 0.85 } = {}) {
  try {
    if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return file
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
    if (scale === 1 && file.size <= SKIP_BELOW_BYTES) {
      bitmap.close?.()
      return file
    }
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close?.()
    const type = file.type === 'image/png' ? 'image/png' : 'image/jpeg'
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, type, quality))
    if (!blob || blob.size >= file.size) return scale < 1 && blob ? asFile(blob, file, type) : file
    return asFile(blob, file, type)
  } catch {
    return file
  }
}

const asFile = (blob, original, type) => {
  const base = (original.name || 'photo').replace(/\.[^.]+$/, '')
  return new File([blob], `${base}.${type === 'image/png' ? 'png' : 'jpg'}`, { type })
}
