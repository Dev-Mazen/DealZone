import { Layers } from 'lucide-react'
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
      </div>
    </div>
  )
}
