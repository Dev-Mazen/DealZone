import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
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

const pending = { companyVerificationStatus: 'Pending', documents: [], verificationMethod: 'None', verificationLevel: 'None', missingBaseDocuments: ['CommercialRegister', 'TaxCard'] }

function mount(user) {
  useAuthStore.setState({ user })
  companyService.getVerificationStatus.mockResolvedValue(pending)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/onboarding/verification']}>
        <Routes>
          <Route path="/onboarding/verification" element={<VerificationPage />} />
          <Route path="/onboarding/company" element={<div>company-form</div>} />
          <Route path="/settings/company" element={<div>company-settings</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe.each(['en', 'ar'])('VerificationPage onboarding gate and methods (%s)', (lang) => {
  const tr = (k) => getTranslation(k, lang)
  beforeEach(() => { vi.clearAllMocks(); useUIStore.setState({ language: lang }) })

  it('a user with no company is sent to company onboarding and no verification call is made', async () => {
    mount({ id: 'u1', company: null })
    expect(await screen.findByText('company-form')).toBeInTheDocument()
    expect(companyService.getVerificationStatus).not.toHaveBeenCalled()
  })

  it('a company with incomplete information is sent to complete it first', async () => {
    mount({ id: 'u1', company: { id: 'c1', companyType: 'Supplier', isProfileComplete: false } })
    expect(await screen.findByText('company-settings')).toBeInTheDocument()
    expect(companyService.getVerificationStatus).not.toHaveBeenCalled()
  })

  it.each(['Documents', 'FieldVisit', 'Both'])('submits the chosen method %s', async (m) => {
    companyService.submitForReview.mockResolvedValue(undefined)
    mount({ id: 'u1', company: { id: 'c1', companyType: 'Supplier', isProfileComplete: true } })
    fireEvent.click((await screen.findByTestId('method-chooser')).querySelector(`button:nth-child(${['Documents', 'FieldVisit', 'Both'].indexOf(m) + 1})`))
    const submit = screen.getByRole('button', { name: tr('verification.submitForAdminReview') })
    if (m === 'FieldVisit') {
      expect(screen.queryByText(tr('verification.docType.TaxCard'))).toBeNull()
      fireEvent.click(submit)
      await waitFor(() => expect(companyService.submitForReview).toHaveBeenCalledWith('FieldVisit'))
    } else {
      expect(submit).toBeDisabled() // documents are needed for this method
    }
  })
})
