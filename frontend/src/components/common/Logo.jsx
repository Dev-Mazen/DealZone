import { Link } from 'react-router-dom'
import { useTranslation } from '../../hooks/useTranslation'
import logoTransparent from '../../assets/logo-transparent.png'

/**
 * Official DealZone Logo Component
 * - Uses the tightly cropped transparent DealZone logo mark (no artificial white box)
 * - Seamlessly blends into light, dark, and navbar backgrounds
 * - Correctly renders brand name order in both RTL (ديل زون) and LTR (DEAL ZONE)
 * - Smoothly scrolls to the top of the page when clicked while already on the Landing Page ("/")
 * - Safe for standalone rendering outside Router (e.g. FullPageSpinner during app loading)
 */
export default function Logo({
  size = 'md',
  showText = true,
  variant = 'default',
  className = '',
  link = true,
}) {
  const { language, t: tx } = useTranslation()
  const isAr = language === 'ar'

  // The mark is sized to the height of the name + tagline block next to it, so neither one dominates.
  const sizeMap = {
    sm: { img: 'h-10 w-auto max-w-[56px]', box: 'p-2 rounded-2xl', gap: 'gap-3', text: 'text-lg', sub: 'text-[10px]', tag: 'text-xs' },
    md: { img: 'h-8 sm:h-12 w-auto max-w-[40px] sm:max-w-[68px]', box: 'p-1 sm:p-2 rounded-xl sm:rounded-2xl', gap: 'gap-1.5 sm:gap-3', text: 'text-sm sm:text-2xl whitespace-nowrap', sub: 'hidden sm:block text-xs', tag: 'text-xs' },
    lg: { img: 'h-12 sm:h-[52px] w-auto max-w-[72px]', box: 'p-1.5 rounded-xl', gap: 'gap-2.5', text: 'text-2xl sm:text-[28px]', sub: 'text-[11px] sm:text-xs', tag: 'text-sm' },
    xl: { img: 'h-14 sm:h-16 w-auto max-w-[96px]', box: 'p-2 rounded-2xl', gap: 'gap-3', text: 'text-3xl sm:text-4xl', sub: 'text-xs sm:text-sm', tag: 'text-base' },
  }

  const currentSize = sizeMap[size] || sizeMap.md
  const isWhite = variant === 'white'

  // Smooth scroll to top when clicked on landing page without page reload
  const handleLogoClick = (e) => {
    if (typeof window !== 'undefined' && (window.location.pathname === '/' || window.location.pathname === '')) {
      e.preventDefault()
      window.scrollTo({
        top: 0,
        left: 0,
        behavior: 'smooth',
      })
    }
  }

  const content = (
    <div className={`inline-flex items-center ${currentSize.gap} min-w-0 max-w-full select-none group ${className}`}>
      {/* Official DealZone Logo Mark:
          - On dark backgrounds (isWhite / footer / dark heroes): Rendered cleanly with NO box or border.
          - On light backgrounds: Rendered inside a dark navy executive box so the white emblem elements pop with high contrast.
      */}
      {isWhite ? (
        <div className={`${currentSize.img} shrink-0 flex items-center justify-center transition-all duration-200 group-hover:scale-105`}>
          <img
            src={logoTransparent}
            alt={tx('logo.alt')}
            className="h-full w-auto object-contain block drop-shadow-md"
            loading="eager"
          />
        </div>
      ) : (
        <div
          className={`${currentSize.img} shrink-0 flex items-center justify-center ${currentSize.box} bg-gradient-to-b from-[#06245B] to-[#041638] shadow-[0_4px_12px_rgba(6,36,91,0.25)] border border-[#06245B] transition-all duration-200 group-hover:scale-105 group-hover:shadow-[0_6px_16px_rgba(6,36,91,0.35)]`}
        >
          <img
            src={logoTransparent}
            alt={tx('logo.alt')}
            className="h-full w-auto object-contain block drop-shadow-sm"
            loading="eager"
          />
        </div>
      )}

      {showText && (
        <div className="hidden min-[340px]:flex flex-col text-start min-w-0">
          {isAr ? (
            /* Arabic Brand Rendering: ديل زون (Only Arabic text, no English duplicate) */
            <>
              <div
                dir="rtl"
                className={`inline-flex items-center gap-1.5 font-extrabold tracking-tight leading-none ${currentSize.text}`}
              >
                <span className={isWhite ? 'text-white' : 'text-[#06245B]'}>
                  {tx('logo.brandDeal')}
                </span>
                <span className="text-[#00D9F5]">
                  {tx('logo.brandZone')}
                </span>
              </div>
              <span
                className={`${currentSize.sub} font-semibold tracking-wider leading-tight mt-1 ${
                  isWhite ? 'text-slate-300' : 'text-[#64748B]'
                }`}
              >
                {tx('logo.tagline')}
              </span>
            </>
          ) : (
            /* English Brand Rendering: DEAL ZONE (explicit LTR prevents reversal) */
            <>
              <div
                dir="ltr"
                className={`inline-flex items-center gap-1 font-extrabold tracking-tight leading-none ${currentSize.text}`}
              >
                <span className={isWhite ? 'text-white' : 'text-[#06245B]'}>
                  DEAL
                </span>
                <span className="text-[#00D9F5]">
                  ZONE
                </span>
              </div>
              <span
                className={`${currentSize.sub} uppercase font-semibold tracking-wider leading-tight mt-1 ${
                  isWhite ? 'text-slate-300' : 'text-[#64748B]'
                }`}
              >
                {tx('logo.tagline')}
              </span>
            </>
          )}
        </div>
      )}
    </div>
  )

  if (link) {
    return (
      <Link
        to="/"
        onClick={handleLogoClick}
        className="inline-flex items-center shrink-0 cursor-pointer"
        aria-label={tx('logo.home')}
      >
        {content}
      </Link>
    )
  }

  return content
}
