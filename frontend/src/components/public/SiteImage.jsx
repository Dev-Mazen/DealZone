import { ImageIcon } from 'lucide-react'
import { useTranslation } from '../../hooks/useTranslation'

/**
 * P2 A-01 / S-08: public-page images. Kept photos are WebP (1280px) with width/height and lazy loading.
 * Where a photo was removed, a neutral brand placeholder stands in until a real photo arrives
 * (the list is in docs/IMAGES_TODO.md). Never an image from the internet.
 */
export const SITE_IMAGES = {
  workshop: { src: '/images/about-why-choose-us.webp', width: 1280, height: 698 },
  rfq: { src: '/images/rfqs-competitive-pricing.webp', width: 1280, height: 698 },
}

export default function SiteImage({ name, alt, className = '', eager = false, label }) {
  const { t } = useTranslation()
  const img = name ? SITE_IMAGES[name] : null
  if (img) {
    return (
      <img
        src={img.src}
        width={img.width}
        height={img.height}
        alt={alt}
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
        className={className}
      />
    )
  }
  return (
    <div
      role="img"
      aria-label={alt || t('image.placeholder')}
      data-testid="image-placeholder"
      className={`${className} flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#EAF4FF] to-[#F4F7FB] text-[#1266D6]`}
    >
      <ImageIcon size={32} strokeWidth={1.5} aria-hidden="true" />
      <span className="text-xs font-semibold text-[#06245B]">DealZone</span>
      {label && <span className="text-[11px] text-[#64748B]">{label}</span>}
    </div>
  )
}
