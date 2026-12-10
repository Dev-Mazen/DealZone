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

const settings = {
  ratePercent: null, minAmount: null, maxAmount: null, freeDeals: null, source: 'none', featureEnabled: false, updatedAtUtc: null,
  commissionEnabled: null, vatRegistered: false, vatRatePercent: 14,
}

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><AdminCommissionPage /></QueryClientProvider>)
}

describe.each([
  ['en', 'Commission is OFF', /until the company is registered/, 'Save', 'Commission rate', /registered for VAT/, /Deal value/, /Supplier pays DealZone/, /VAT on the commission/],
  ['ar', 'العمولة متوقفة', /لحد ما الشركة تتسجّل/, 'حفظ', 'نسبة العمولة', /مسجّلة في ضريبة القيمة المضافة/, /قيمة الصفقة/, /المورّد بيدفع لـ DealZone/, /الضريبة على العمولة/],
])('AdminCommissionPage (%s)', (lang, offText, why, saveLabel, rateLabel, vatLabel, dealLabel, supplierPays, vatRow) => {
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
      {
        ratePercent: 2.5, minAmount: null, maxAmount: null, freeDeals: null,
        commissionEnabled: false, vatRegistered: false, vatRatePercent: 14,
      }))
  })

  it('starts as not VAT-registered: VAT rate is disabled and the calculator shows no VAT line', async () => {
    mount()
    const registered = await screen.findByLabelText(vatLabel)
    expect(registered).not.toBeChecked()
    expect(document.getElementById('vatRatePercent')).toBeDisabled()

    await userEvent.type(await screen.findByLabelText(new RegExp(rateLabel)), '2')
    await userEvent.type(screen.getByLabelText(dealLabel), '100000')
    expect(await screen.findByText(supplierPays)).toBeInTheDocument()
    expect(screen.queryByText(vatRow)).not.toBeInTheDocument()
  })

  it('once registered, VAT is added to the commission only and is sent on save', async () => {
    mount()
    await userEvent.click(await screen.findByLabelText(vatLabel))
    expect(document.getElementById('vatRatePercent')).toBeEnabled()
    await userEvent.type(screen.getByLabelText(new RegExp(rateLabel)), '2')
    await userEvent.type(screen.getByLabelText(dealLabel), '100000')
    expect(await screen.findByText(vatRow)).toBeInTheDocument()   // 14% of the 2,000 commission, not of the deal
    await userEvent.click(screen.getByRole('button', { name: saveLabel }))
    await waitFor(() => expect(adminService.updateCommission).toHaveBeenCalledWith(
      expect.objectContaining({ ratePercent: 2, vatRegistered: true, vatRatePercent: 14 })))
  })

  it('shows the change log as readable field changes, not raw JSON', async () => {
    adminService.getCommissionAudit.mockResolvedValue([{
      id: 'a1', changedAtUtc: '2026-12-10T10:00:00Z',
      beforeJson: '{"ratePercent":null,"vatRegistered":false}', afterJson: '{"ratePercent":2,"vatRegistered":true}',
    }])
    mount()
    expect(await screen.findByText(lang === 'en' ? 'Registered for VAT' : 'مسجّلة في الضريبة')).toBeInTheDocument()
    expect(screen.queryByText(/ratePercent/)).not.toBeInTheDocument()
  })
})
