import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { companyService } from '../../shared/api/services/companyService'
import { useUIStore } from '../../store/uiStore'
import { useAuthStore } from '../../store/authStore'
import { getTranslation } from '../../hooks/useTranslation'
import VerificationPage from './VerificationPage'

vi.mock('../../hooks/useToast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }))
vi.mock('../../shared/api/services/companyService', () => ({
  companyService: { getVerificationStatus: vi.fn(), submitForReview: vi.fn(), deleteVerificationDocument: vi.fn(), uploadVerificationDocument: vi.fn() },
}))

const doc = (documentType) => ({ id: documentType, documentType, fileName: `${documentType}.pdf`, fileSizeBytes: 10, status: 'Pending', uploadedAtUtc: '2026-12-01T10:00:00Z' })

function mount(status, companyType = 'Supplier') {
  useAuthStore.setState({ user: { id: 'u1', company: { id: 'c1', companyType, canPerformCommercialActivities: false } } })
  companyService.getVerificationStatus.mockResolvedValue(status)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><MemoryRouter><VerificationPage /></MemoryRouter></QueryClientProvider>)
}

// P2 A-11: CR and tax card are both optional; with one or none the supplier is told a field visit will be done.
describe.each(['en', 'ar'])('VerificationPage verification route (%s)', (lang) => {
  const tr = (k) => getTranslation(k, lang)
  beforeEach(() => { vi.clearAllMocks(); useUIStore.setState({ language: lang }) })

  it('no documents: field-visit notice, no "required" badge, submit enabled', async () => {
    mount({ companyVerificationStatus: 'Pending', documents: [], verificationRoute: 'FieldVisit', verificationLevel: 'None', missingBaseDocuments: ['CommercialRegister', 'TaxCard'] })
    expect(await screen.findByText(tr('verification.fieldVisitNotice.body'))).toBeInTheDocument()
    expect(screen.queryByText(lang === 'ar' ? 'إلزامي' : 'Required')).toBeNull()
    expect(screen.getAllByText(tr('verification.baseDoc'))).toHaveLength(2)
    const submit = screen.getByRole('button', { name: lang === 'ar' ? 'إرسال المستندات للمراجعة' : 'Submit for Admin Review' })
    expect(submit).not.toBeDisabled()
  })

  it('one document under review: field-visit notice and an upload button for the missing one only', async () => {
    mount({ companyVerificationStatus: 'UnderReview', documents: [doc('TaxCard')], verificationRoute: 'FieldVisit', verificationLevel: 'None', missingBaseDocuments: ['CommercialRegister'] })
    expect(await screen.findByTestId('field-visit-notice')).toBeInTheDocument()
    expect(screen.getAllByText(lang === 'ar' ? 'رفع ملف' : 'Upload File')).toHaveLength(1)
  })

  it('both documents: documents route, no field-visit notice', async () => {
    mount({ companyVerificationStatus: 'Pending', documents: [doc('CommercialRegister'), doc('TaxCard')], verificationRoute: 'Documents', verificationLevel: 'None', missingBaseDocuments: [] })
    expect(await screen.findByText(`✓ ${tr('verification.bothDocsReady')}`)).toBeInTheDocument()
    expect(screen.queryByTestId('field-visit-notice')).toBeNull()
  })

  it.each([['FieldVerified', 'verification.approved.FieldVerified'], ['Documents', 'verification.approved.Documents']])(
    'approved at level %s states the right verification type', async (level, key) => {
      mount({ companyVerificationStatus: 'Approved', documents: [], verificationRoute: 'FieldVisit', verificationLevel: level, missingBaseDocuments: [] })
      expect(await screen.findByText(tr(key))).toBeInTheDocument()
      if (level === 'FieldVerified') expect(screen.queryByText(tr('verification.approved.Documents'))).toBeNull()
    })

  it('buyer with no documents can submit, via the main button or the unregistered card', async () => {
    companyService.submitForReview.mockResolvedValue(undefined)
    mount({ companyVerificationStatus: 'Pending', documents: [], verificationRoute: 'FieldVisit', verificationLevel: 'None', missingBaseDocuments: ['CommercialRegister', 'TaxCard'] }, 'Buyer')
    const main = await screen.findByRole('button', { name: tr('verification.submitForAdminReview') })
    expect(main).not.toBeDisabled()
    expect(screen.queryByText(`⚠️ ${tr('verification.buyerDocNeeded')}`)).toBeNull()
    fireEvent.click(within(screen.getByTestId('unregistered-card')).getByRole('button', { name: tr('verification.unregistered.submit') }))
    await waitFor(() => expect(companyService.submitForReview).toHaveBeenCalledTimes(1))
  })

  it('offers "complete later" with the limited-account note', async () => {
    mount({ companyVerificationStatus: 'Pending', documents: [], verificationRoute: 'FieldVisit', verificationLevel: 'None', missingBaseDocuments: ['CommercialRegister', 'TaxCard'] })
    const later = within(await screen.findByTestId('verify-later'))
    expect(later.getByRole('button', { name: tr('verification.later.button') })).toBeInTheDocument()
    expect(later.getByText(tr('verification.later.note'))).toBeInTheDocument()
  })
})
