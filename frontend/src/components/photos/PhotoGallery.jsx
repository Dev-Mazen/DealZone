import { useState } from 'react'
import { useTranslation } from '../../hooks/useTranslation'
import AuthImage from './AuthImage'
import PhotoLightbox from './PhotoLightbox'

/**
 * Read-only row of thumbnails that open in the lightbox. Photos are `{ id, src }` or `{ id, load }` (see PhotoLightbox).
 * Shows nothing when there are no photos: photos are always optional.
 */
export default function PhotoGallery({ photos, size = 'md', className = '', testId = 'photo-gallery' }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(null)
  if (!photos?.length) return null
  const box = size === 'sm' ? 'w-14 h-14' : 'w-20 h-20 sm:w-24 sm:h-24'

  return (
    <>
      <div className={`flex flex-wrap gap-2 ${className}`} data-testid={testId}>
        {photos.map((p, i) => (
          <button key={p.id} type="button" onClick={() => setOpen(i)} aria-label={t('photo.open', { n: i + 1 })}
            className={`${box} rounded-xl overflow-hidden border border-slate-200 bg-slate-50 hover:border-[#1266D6] focus-visible:ring-2 focus-visible:ring-[#1266D6]`}>
            {p.load
              ? <AuthImage load={p.load} alt="" className="w-full h-full object-cover" />
              : <img src={p.src} alt="" loading="lazy" className="w-full h-full object-cover" />}
          </button>
        ))}
      </div>
      {open !== null && <PhotoLightbox photos={photos} startIndex={open} onClose={() => setOpen(null)} />}
    </>
  )
}
