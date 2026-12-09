import { Info } from 'lucide-react'
import { useTranslation } from '../../hooks/useTranslation'

/**
 * Shown to the buyer when the RFQ is in a sector that is not open yet.
 * The RFQ is stored (demand test); no offers are promised.
 */
export default function ClosedSectorNotice({ className = '' }) {
  const { t } = useTranslation()
  return (
    <div role="status" className={`flex items-start gap-3 rounded-xl border border-[#1266D6]/30 bg-[#EAF4FF] p-4 ${className}`}>
      <Info size={18} className="text-[#1266D6] mt-0.5 shrink-0" />
      <div>
        <p className="text-sm font-semibold text-[#06245B]">{t('sector.closed.title')}</p>
        <p className="text-sm text-[#64748B] mt-0.5">{t('sector.closed.body')}</p>
      </div>
    </div>
  )
}
