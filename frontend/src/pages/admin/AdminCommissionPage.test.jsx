import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { adminService } from '../../shared/api/services/adminService'
import { useUIStore } from '../../store/uiStore'
import AdminCommissionPage from './AdminCommissionPage'

vi.mock('../../hooks/useToast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }))
vi.mock('../../shared/api/services/adminService', () => ({
  adminService: { getCommission: vi.fn(), updateCommission: vi.fn(), getCommissionAudit: vi.fn() },
}))

const settings = { ratePercent: null, minAmount: null, maxAmount: null, freeDeals: null, source: 'none', featureEnabled: false, updatedAtUtc: null }

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><AdminCommissionPage /></QueryClientProvider>)
}

describe.each([
  ['en', 'Commission is OFF', /until the company is registered/, 'Save', 'Commission rate'],
  ['ar', 'العمولة متوقفة', /لحد ما الشركة تتسجّل/, 'حفظ', 'نسبة العمولة'],
])('AdminCommissionPage (%s)', (lang, offText, why, saveLabel, rateLabel) => {
  beforeEach(() => {
    vi.clearAllMocks()
    useUIStore.setState({ language: lang })
    adminService.getCommission.mockResolvedValue(settings)
    adminService.getCommissionAudit.mockResolvedValue([])
    adminService.updateCommission.mockResolvedValue(settings)
  })

  it('says commission is OFF and why, with empty (undecided) fields', async () => {
    mount()
    expect(await screen.findByText(offText)).toBeInTheDocument()
    expect(screen.getByText(why)).toBeInTheDocument()
    expect(screen.getByLabelText(new RegExp(rateLabel))).toHaveValue(null)
  })

  it('saves the typed values; empty fields go as null', async () => {
    mount()
    const rate = await screen.findByLabelText(new RegExp(rateLabel))
    await userEvent.type(rate, '2.5')
    await userEvent.click(screen.getByRole('button', { name: saveLabel }))
    await waitFor(() => expect(adminService.updateCommission).toHaveBeenCalledWith(
      { ratePercent: 2.5, minAmount: null, maxAmount: null, freeDeals: null }))
  })
})
