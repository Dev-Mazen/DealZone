import { useId, useRef, useState } from 'react'
import { Camera, ImagePlus, Loader2, X } from 'lucide-react'
import { useTranslation } from '../../hooks/useTranslation'
import { ACCEPT_ATTR, isAcceptedImage, shrinkImage } from '../../utils/imageResize'
import AuthImage from './AuthImage'

/**
 * Optional photos (JPG, PNG, WebP): thumbnails with a remove button, a count limit, per-photo upload progress and,
 * on phones, a "take a photo" button that opens the camera. Controlled: the parent owns `items` and decides when the
 * files are uploaded (see usePhotoDrafts). Each photo is shrunk in the browser before `onAdd` gets it.
 *
 * items: [{ id, previewUrl | src | load, status?, progress?, error? }]
 */
export default function PhotoPicker({
  items,
  max = 5,
  maxBytes = 5 * 1024 * 1024,
  onAdd,
  onRemove,
  disabled = false,
  label,
  hint,
  showCamera = true,
  testId = 'photo-picker',
}) {
  const { t } = useTranslation()
  const id = useId()
  const galleryRef = useRef(null)
  const cameraRef = useRef(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const full = items.length >= max

  const handle = async (e) => {
    const picked = Array.from(e.target.files || [])
    e.target.value = '' // the same photo can be picked again after removing it
    if (!picked.length) return
    setError(null)

    const valid = picked.filter(isAcceptedImage)
    let message = valid.length < picked.length ? t('photo.fileType') : null
    const room = Math.max(0, max - items.length)
    if (valid.length > room) message = t('photo.limitReached', { max })

    setBusy(true)
    const prepared = []
    for (const file of valid.slice(0, room)) {
      const small = await shrinkImage(file)
      if (small.size > maxBytes) message = t('photo.fileTooLarge')
      else prepared.push(small)
    }
    setBusy(false)
    if (prepared.length) onAdd(prepared)
    setError(message)
  }

  const tile = 'relative w-20 h-20 sm:w-24 sm:h-24 rounded-xl overflow-hidden border border-slate-200 bg-slate-50'

  return (
    <div className="space-y-2" data-testid={testId}>
      <div className="flex items-center justify-between gap-2">
        <span id={`${id}-label`} className="text-sm font-semibold text-[#06245B]">{label || t('photo.add')}</span>
        <span className="text-xs text-[#64748B]" data-testid="photo-count">{t('photo.count', { count: items.length, max })}</span>
      </div>

      {items.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-labelledby={`${id}-label`}>
          {items.map((it, i) => (
            <li key={it.id} className={tile} data-testid="photo-thumb">
              {it.load
                ? <AuthImage load={it.load} alt="" className="w-full h-full object-cover" />
                : <img src={it.previewUrl || it.src} alt={t('photo.alt', { n: i + 1, total: items.length })} className="w-full h-full object-cover" />}
              {it.status === 'uploading' && (
                <div className="absolute inset-0 bg-[#06245B]/60 text-white text-xs flex flex-col items-center justify-center gap-1" role="status">
                  <Loader2 size={16} className="animate-spin" />
                  {t('photo.uploading', { percent: it.progress ?? 0 })}
                </div>
              )}
              {it.status === 'error' && (
                <div className="absolute inset-x-0 bottom-0 bg-[#EF4444] text-white text-[10px] text-center py-0.5" role="alert">{t('photo.failed')}</div>
              )}
              {!disabled && it.status !== 'uploading' && (
                <button type="button" onClick={() => onRemove(it.id)} aria-label={t('photo.remove')}
                  className="absolute top-1 end-1 w-6 h-6 rounded-full bg-white/90 text-[#06245B] hover:bg-white flex items-center justify-center shadow">
                  <X size={14} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {!full && (
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={disabled || busy} onClick={() => galleryRef.current?.click()}
            className="inline-flex items-center gap-2 h-10 px-4 rounded-xl border border-dashed border-[#1266D6]/50 text-sm font-semibold text-[#1266D6] hover:bg-[#EAF4FF] disabled:opacity-50">
            {busy ? <Loader2 size={16} className="animate-spin" /> : <ImagePlus size={16} />}
            {items.length ? t('photo.addMore') : t('photo.choose')}
          </button>
          {showCamera && (
            <button type="button" disabled={disabled || busy} onClick={() => cameraRef.current?.click()}
              className="inline-flex items-center gap-2 h-10 px-4 rounded-xl border border-dashed border-[#1266D6]/50 text-sm font-semibold text-[#1266D6] hover:bg-[#EAF4FF] disabled:opacity-50 sm:hidden">
              <Camera size={16} />
              {t('photo.camera')}
            </button>
          )}
          <input ref={galleryRef} type="file" accept={ACCEPT_ATTR} multiple={max - items.length > 1} className="sr-only" tabIndex={-1}
            aria-label={t('photo.choose')} data-testid="photo-input" onChange={handle} />
          <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1}
            aria-label={t('photo.camera')} data-testid="photo-camera-input" onChange={handle} />
        </div>
      )}

      <p className="text-xs text-[#64748B]">{hint || t('photo.hint')}</p>
      {error && <p role="alert" className="text-xs text-[#EF4444]">{error}</p>}
    </div>
  )
}
