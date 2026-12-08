import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { adminService } from '../../shared/api/services/adminService'
import { useUIStore } from '../../store/uiStore'
import AdminVerificationDetailPage from './AdminVerificationDetailPage'

vi.mock('../../hooks/useToast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }))
vi.mock('../../shared/api/services/adminService', () => ({
  adminService: { getCompanyVerificationDetail: vi.fn() },
}))

const doc = (over) => ({
  id: 'd1', documentType: 'TaxCard', fileName: 'tax.pdf', fileSizeBytes: 2048, contentType: 'application/pdf',
  status: 'Pending', uploadedAtUtc: '2026-12-01T10:00:00Z', fileMissing: false, ...over,
})
const detail = (documents) => ({
  companyId: 'c1', legalName: 'Weaver Co', tradeName: 'Weaver', verificationStatus: 'UnderReview',
  documents, decisionHistory: [],
})

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/admin/verification/c1']}>
        <Routes>
          <Route path="/admin/verification/:companyId" element={<AdminVerificationDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  )
}

describe('AdminVerificationDetailPage: missing files', () => {
  beforeEach(() => useUIStore.setState({ language: 'en' }))

  it('warns and disables approval when a file is missing', async () => {
    adminService.getCompanyVerificationDetail.mockResolvedValue(
      detail([doc({ id: 'd1' }), doc({ id: 'd2', documentType: 'CommercialRegister', fileMissing: true })])
    )
    mount()

    expect(await screen.findByRole('alert')).toHaveTextContent(/missing/i)
    expect(screen.getByText('File missing')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Approve Company/i })).toBeDisabled()
  })

  it('allows approval when every file exists', async () => {
    adminService.getCompanyVerificationDetail.mockResolvedValue(detail([doc({ id: 'd1' })]))
    mount()

    expect(await screen.findByRole('button', { name: /Approve Company/i })).toBeEnabled()
    expect(screen.queryByText('File missing')).not.toBeInTheDocument()
  })
})
