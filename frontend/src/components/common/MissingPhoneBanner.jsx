import { Link, useLocation } from 'react-router-dom'
import { Phone } from 'lucide-react'
import { useAuthStore } from '../../store/authStore'
import { useTranslation } from '../../hooks/useTranslation'

/**
 * Shown to signed-in accounts created before the mobile number became required.
 * They keep working normally; this only asks them to add the number in their profile.
 */
export default function MissingPhoneBanner() {
  const user = useAuthStore((s) => s.user)
  const { t } = useTranslation()
  const { pathname } = useLocation()

  if (!user || user.phoneNumber || pathname.startsWith('/profile')) return null

  return (
    <div
      role="status"
      className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
    >
      <span className="flex items-center gap-2">
        <Phone size={16} className="shrink-0" />
        {t('phone.missingBanner')}
      </span>
      <Link to="/profile" className="font-semibold text-[#1266D6] hover:underline">
        {t('phone.addNow')}
      </Link>
    </div>
  )
}
