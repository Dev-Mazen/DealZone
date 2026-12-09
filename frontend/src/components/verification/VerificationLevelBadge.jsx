import { ShieldCheck } from 'lucide-react'
import { useTranslation } from '../../hooks/useTranslation'

/**
 * Verification badge with the level (item 14): "Verified: documents" (level 1) or "Verified: field visit" (level 2).
 * The level comes from the API, which computes it from the verification records; the UI never sets it.
 */
export default function VerificationLevelBadge({ level, size = 'sm', showDetail = false }) {
  const { t } = useTranslation()
  const known = level === 'Documents' || level === 'FieldVerified'
  const label = known ? t(`verification.level.${level}`) : t('verification.level.verified')
  const small = size === 'sm'
  return (
    <span className="inline-flex flex-col items-start gap-0.5" data-testid="verification-level-badge">
      <span
        className={`inline-flex items-center gap-1 font-bold text-emerald-700 bg-emerald-50 border border-emerald-200/60 rounded-full ${small ? 'text-[11px] px-2.5 py-0.5' : 'text-xs px-3 py-1'}`}
      >
        <ShieldCheck size={small ? 12 : 14} className="text-emerald-600" />
        <span>{label}</span>
      </span>
      {showDetail && known && <span className="text-[11px] text-[#64748B]">{t(`verification.level.${level}.detail`)}</span>}
    </span>
  )
}
