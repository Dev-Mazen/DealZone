import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ShieldCheck } from 'lucide-react'
import Modal from '../ui/Modal'
import Button from '../ui/Button'
import { useTranslation } from '../../hooks/useTranslation'
import { usePermissions } from '../../hooks/usePermissions'
import { VERIFICATION_REQUIRED_EVENT } from '../../shared/api/axios'
import ROUTES from '../../constants/routes'

export const VerificationPromptContext = createContext(null)

/** "To continue, complete your company verification" prompt, used by every blocked action. */
export function VerificationRequiredModal({ open, onClose }) {
  const { t } = useTranslation()
  const { hasCompany } = usePermissions()
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('unverifiedBrowse.modal.title')}
      size="md"
      footer={
        <div className="flex flex-wrap justify-end gap-3">
          <Button variant="ghost" size="md" onClick={onClose}>{t('common.close')}</Button>
          <Button
            as={Link}
            to={hasCompany ? ROUTES.VERIFICATION : ROUTES.COMPANY_ONBOARDING}
            variant="primary"
            size="md"
            onClick={onClose}
          >
            {hasCompany ? t('unverifiedBrowse.modal.cta') : t('unverifiedBrowse.modal.ctaCompany')}
          </Button>
        </div>
      }
    >
      <div className="flex items-start gap-4">
        <div className="w-12 h-12 shrink-0 rounded-2xl bg-[#EAF4FF] text-[#1266D6] flex items-center justify-center">
          <ShieldCheck size={26} />
        </div>
        <p className="text-sm text-[#64748B] leading-relaxed">{t('unverifiedBrowse.modal.body')}</p>
      </div>
    </Modal>
  )
}

/** Owns the modal; opened by `useRequireVerified` or by a backend "company not approved" rejection. */
export function VerificationPromptProvider({ children }) {
  const [open, setOpen] = useState(false)
  const show = useCallback(() => setOpen(true), [])
  const close = useCallback(() => setOpen(false), [])

  useEffect(() => {
    window.addEventListener(VERIFICATION_REQUIRED_EVENT, show)
    return () => window.removeEventListener(VERIFICATION_REQUIRED_EVENT, show)
  }, [show])

  const value = useMemo(() => ({ show }), [show])
  return (
    <VerificationPromptContext.Provider value={value}>
      {children}
      <VerificationRequiredModal open={open} onClose={close} />
    </VerificationPromptContext.Provider>
  )
}

export function useVerificationPrompt() {
  return useContext(VerificationPromptContext)
}
