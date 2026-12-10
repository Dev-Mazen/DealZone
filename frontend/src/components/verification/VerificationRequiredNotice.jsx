import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { ShieldCheck } from 'lucide-react'
import Button from '../ui/Button'
import { useTranslation } from '../../hooks/useTranslation'
import { useRequireVerified } from '../../hooks/useRequireVerified'
import ROUTES from '../../constants/routes'

/** Page-level stand-in for an action page (create RFQ, submit offer) opened directly by an unverified company. */
export default function VerificationRequiredNotice() {
  const { t } = useTranslation()
  const { promptVerification } = useRequireVerified()
  useEffect(() => { promptVerification() }, [promptVerification])
  return (
    <div className="max-w-xl mx-auto py-12 text-center" data-testid="verification-required-notice">
      <div className="w-16 h-16 mx-auto mb-4 rounded-3xl bg-[#EAF4FF] text-[#1266D6] flex items-center justify-center">
        <ShieldCheck size={32} />
      </div>
      <h2 className="text-xl font-bold text-[#06245B] mb-2">{t('unverifiedBrowse.modal.title')}</h2>
      <p className="text-sm text-[#64748B] mb-6 leading-relaxed">{t('unverifiedBrowse.modal.body')}</p>
      <Button as={Link} to={ROUTES.VERIFICATION} variant="primary" size="md">{t('unverifiedBrowse.modal.cta')}</Button>
    </div>
  )
}
