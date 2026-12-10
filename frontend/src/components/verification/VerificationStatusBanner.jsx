import { Link, useLocation } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Clock, ShieldAlert, ShieldCheck, Truck } from 'lucide-react'
import { usePermissions } from '../../hooks/usePermissions'
import { useTranslation } from '../../hooks/useTranslation'
import { useAuthStore } from '../../store/authStore'
import { companyService } from '../../shared/api/services/companyService'
import ROUTES from '../../constants/routes'

/** Maps the company's verification status (and route) to one of the banner states. */
export function bannerState(status, route) {
  if (status === 'Rejected') return 'rejected'
  if (status === 'ChangesRequired') return 'changes'
  if (status === 'Pending') return 'notSubmitted'
  return route === 'FieldVisit' ? 'fieldVisit' : 'underReview'
}

const ICONS = { notSubmitted: ShieldAlert, underReview: Clock, fieldVisit: Truck, changes: ShieldAlert, rejected: ShieldAlert }

/**
 * Persistent, status-aware notice shown to a signed-in company that is not verified yet.
 * The company still browses normally; actions open the verification prompt.
 */
export default function VerificationStatusBanner() {
  const user = useAuthStore((s) => s.user)
  const { t } = useTranslation()
  const { pathname } = useLocation()
  const { hasCompany, isVerified, isSystemAdmin } = usePermissions()
  const active = hasCompany && !isVerified && !isSystemAdmin

  const { data } = useQuery({
    queryKey: ['company', 'verification'],
    queryFn: () => companyService.getVerificationStatus(),
    enabled: active,
    staleTime: 60_000,
  })

  if (!active || pathname.startsWith('/onboarding')) return null

  const status = data?.companyVerificationStatus ?? user?.company?.verificationStatus
  const state = bannerState(status, data?.verificationRoute)
  const Icon = ICONS[state] || ShieldCheck
  const urgent = state === 'rejected' || state === 'changes'

  return (
    <div
      role="status"
      data-testid="verification-banner"
      data-state={state}
      className={[
        'mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm',
        urgent ? 'border-red-200 bg-red-50 text-red-900' : 'border-amber-200 bg-amber-50 text-amber-900',
      ].join(' ')}
    >
      <span className="flex items-start gap-2 min-w-0">
        <Icon size={18} className="shrink-0 mt-0.5" />
        <span>
          <strong className="font-bold">{t(`unverifiedBrowse.banner.${state}.title`)}</strong>{' '}
          {t(`unverifiedBrowse.banner.${state}.body`)}
        </span>
      </span>
      <Link to={ROUTES.VERIFICATION} className="font-semibold text-[#1266D6] hover:underline whitespace-nowrap">
        {t(`unverifiedBrowse.banner.${state}.cta`)}
      </Link>
    </div>
  )
}
