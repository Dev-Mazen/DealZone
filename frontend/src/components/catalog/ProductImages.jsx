import { useState } from 'react'
import { Images } from 'lucide-react'
import { useTranslation } from '../../hooks/useTranslation'
import PhotoLightbox from '../photos/PhotoLightbox'

/** The photos of a marketplace product: the first one as a picture, a tap opens all of them. Nothing when there are none. */
export default function ProductImages({ images, className = '' }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  if (!images?.length) return null
  const photos = images.map((src) => ({ id: src, src }))
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={t('photo.open', { n: 1 })} data-testid="product-image"
        className={`relative block w-full aspect-[4/3] rounded-2xl overflow-hidden bg-slate-100 border border-slate-200 ${className}`}>
        <img src={images[0]} alt="" loading="lazy" className="w-full h-full object-cover" />
        {images.length > 1 && (
          <span className="absolute bottom-2 end-2 inline-flex items-center gap-1 rounded-full bg-[#06245B]/80 text-white text-[11px] font-semibold px-2 py-0.5">
            <Images size={12} />{images.length}
          </span>
        )}
      </button>
      {open && <PhotoLightbox photos={photos} onClose={() => setOpen(false)} />}
    </>
  )
}
