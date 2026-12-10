import { useTranslation } from '../../hooks/useTranslation'
import SectorIcon from './SectorIcon'

/** The company's own sector shown as a read-only chip (it is chosen once, at onboarding). */
export default function SectorChip({ sector, className = '' }) {
  const { t } = useTranslation()
  if (!sector) return null
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full border border-[#1266D6]/30 bg-[#EAF4FF] text-[#06245B] px-3 py-1.5 text-sm font-bold ${className}`}
      data-testid="sector-chip"
    >
      <SectorIcon icon={sector.icon} size={16} aria-hidden="true" className="text-[#1266D6]" />
      {sector.name}
      {!sector.isOpen && (
        <span className="text-[11px] font-semibold text-[#1266D6] bg-white border border-[#1266D6]/30 rounded-full px-2 py-0.5">
          {t('sector.comingSoon')}
        </span>
      )}
    </span>
  )
}
