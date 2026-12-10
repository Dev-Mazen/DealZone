import { Link } from 'react-router-dom'
import { Layers } from 'lucide-react'
import Button from '../ui/Button'
import { useTranslation } from '../../hooks/useTranslation'
import { useSectors } from '../../hooks/useSectors'

/** Phase 3.5: a company registered in a closed sector sees where it stands instead of an empty dashboard. */
export default function ClosedSectorNotice({ company, showVerifyHint = false }) {
  const { t } = useTranslation()
  const { sectors } = useSectors()
  const sector = company?.sectorId ? sectors.find((s) => s.id === company.sectorId) : null
  if (!sector || sector.isOpen) return null
  return (
    <div className="bg-[#EAF4FF] border border-[#1266D6]/30 rounded-3xl p-5 flex items-start gap-4" role="status" data-testid="closed-sector-notice">
      <div className="w-11 h-11 rounded-2xl bg-white text-[#1266D6] flex items-center justify-center shrink-0">
        <Layers size={22} />
      </div>
      <div className="min-w-0">
        <p className="text-xs font-bold text-[#1266D6]">{sector.name} · {t('sector.comingSoon')}</p>
        <p className="font-bold text-[#06245B] mt-0.5">{t('dashboard.closedSector.title')}</p>
        <p className="text-sm text-[#06245B] mt-1">
          {t(company.notifyOnSectorOpen ? 'dashboard.closedSector.withConsent' : 'dashboard.closedSector.noConsent')}
        </p>
        {showVerifyHint && <p className="text-xs text-[#64748B] mt-1">{t('dashboard.closedSector.verifyHint')}</p>}
        {company.companyType === 'Supplier' ? (
          <div className="mt-3 space-y-2" data-testid="closed-sector-supplier-todo">
            <p className="text-sm font-bold text-[#06245B]">{t('dashboard.closedSector.supplierTodo.title')}</p>
            <ul className="text-sm text-[#06245B] list-disc ps-5 space-y-1">
              <li>{t('dashboard.closedSector.supplierTodo.verify')}</li>
              <li>{t('dashboard.closedSector.supplierTodo.products')}</li>
            </ul>
            <div className="flex flex-wrap gap-2 pt-1">
              <Button as={Link} to="/onboarding/verification" size="sm" variant="outline">{t('dashboard.closedSector.supplierTodo.verifyCta')}</Button>
              <Button as={Link} to="/catalog/my-products" size="sm">{t('dashboard.closedSector.supplierTodo.productsCta')}</Button>
            </div>
          </div>
        ) : (
          <div className="mt-3 space-y-2" data-testid="closed-sector-buyer-todo">
            <p className="text-sm text-[#06245B]">{t('dashboard.closedSector.buyerTodo')}</p>
            <Button as={Link} to="/rfqs/create" size="sm">{t('dashboard.closedSector.buyerTodoCta')}</Button>
          </div>
        )}
      </div>
    </div>
  )
}
