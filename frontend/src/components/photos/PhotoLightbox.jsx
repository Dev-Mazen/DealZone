import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { useTranslation } from '../../hooks/useTranslation'
import AuthImage from './AuthImage'

/**
 * Full-screen viewer for a list of photos: previous / next (arrow keys too), close with Esc or a tap on the
 * background. Photos are `{ id, src }` (public URL) or `{ id, load }` (a function that returns the image Blob).
 */
export default function PhotoLightbox({ photos, startIndex = 0, onClose }) {
  const { t, language } = useTranslation()
  const rtl = language === 'ar'
  const [index, setIndex] = useState(Math.min(startIndex, photos.length - 1))
  const count = photos.length
  const go = (d) => setIndex((i) => (i + d + count) % count)

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose()
      // Arrow keys follow the reading direction: in Arabic the right arrow means "previous".
      if (e.key === 'ArrowRight') go(rtl ? -1 : 1)
      if (e.key === 'ArrowLeft') go(rtl ? 1 : -1)
    }
    document.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count, rtl])

  const photo = photos[index]
  if (!photo) return null
  const alt = t('photo.alt', { n: index + 1, total: count })
  const Prev = rtl ? ChevronRight : ChevronLeft
  const Next = rtl ? ChevronLeft : ChevronRight
  const navBtn = 'absolute top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-white/15 hover:bg-white/30 text-white flex items-center justify-center'

  return createPortal(
    <div
      className="fixed inset-0 z-[10000] bg-[#06245B]/90 flex items-center justify-center p-3"
      role="dialog"
      aria-modal="true"
      aria-label={alt}
      data-testid="photo-lightbox"
      onClick={onClose}
    >
      <button type="button" onClick={onClose} aria-label={t('common.close')}
        className="absolute top-3 end-3 w-11 h-11 rounded-full bg-white/15 hover:bg-white/30 text-white flex items-center justify-center">
        <X size={22} />
      </button>
      {count > 1 && (
        <>
          <button type="button" aria-label={t('photo.prev')} className={`${navBtn} start-3`} onClick={(e) => { e.stopPropagation(); go(-1) }}>
            <Prev size={24} />
          </button>
          <button type="button" aria-label={t('photo.next')} className={`${navBtn} end-3`} onClick={(e) => { e.stopPropagation(); go(1) }}>
            <Next size={24} />
          </button>
        </>
      )}
      <div className="max-w-full max-h-full flex flex-col items-center gap-2" onClick={(e) => e.stopPropagation()}>
        {photo.load ? (
          <AuthImage key={photo.id} load={photo.load} alt={alt} className="max-w-[92vw] max-h-[80vh] min-w-[200px] min-h-[200px] object-contain rounded-lg" />
        ) : (
          <img key={photo.id} src={photo.src} alt={alt} className="max-w-[92vw] max-h-[80vh] object-contain rounded-lg" />
        )}
        <span className="text-white/80 text-sm" aria-live="polite">{t('photo.alt', { n: index + 1, total: count })}</span>
      </div>
    </div>,
    document.body
  )
}
