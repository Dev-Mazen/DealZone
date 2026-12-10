import { Link } from 'react-router-dom'
import { Info } from 'lucide-react'
import Button from '../ui/Button'
import Badge from '../ui/Badge'
import { useTranslation } from '../../hooks/useTranslation'
import { ROUTES } from '../../constants/routes'
import { useAuthStore } from '../../store/authStore'
import SectorRegisterButtons from './SectorRegisterButtons'

export function ComingSoonBadge({ className = '' }) {
  const { t } = useTranslation()
  return (
    <Badge variant="gray" size="sm" className={className}>
      {t('sector.comingSoon')}
    </Badge>
  )
}

/**
 * Shown when a visitor picks a sector that is not open yet. Nothing is listed for it: the only action is an RFQ
 * for that sector (stored as demand, not routed to suppliers, no offers promised).
 */
export default function ClosedSectorPanel({ sector }) {
  const { t } = useTranslation()
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  return (
    <div role="status" className="bg-white rounded-3xl border border-slate-200/80 p-10 text-center space-y-4">
      <div className="mx-auto w-12 h-12 rounded-2xl bg-[#EAF4FF] text-[#1266D6] flex items-center justify-center">
        <Info size={22} />
      </div>
      <h3 className="text-base font-bold text-[#06245B]">
        {sector?.name} <ComingSoonBadge className="ms-1 align-middle" />
      </h3>
      <p className="text-sm text-slate-600 max-w-md mx-auto">{t('sector.closed.message')}</p>
      {isAuthenticated ? (
        <Link to={`${ROUTES.RFQ_CREATE}${sector?.id ? `?catId=${sector.id}` : ''}`}>
          <Button size="sm">{t('sector.closed.cta')}</Button>
        </Link>
      ) : (
        <SectorRegisterButtons sector={sector} />
      )}
      {sector?.code && (
        <p>
          <Link to={ROUTES.SECTOR(sector.code)} className="text-sm font-semibold text-[#1266D6] hover:underline">
            {t('sectorPage.learnMore')}
          </Link>
        </p>
      )}
    </div>
  )
}
