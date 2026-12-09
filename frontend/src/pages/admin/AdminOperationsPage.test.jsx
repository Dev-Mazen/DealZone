import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { adminService } from '../../shared/api/services/adminService'
import { useUIStore } from '../../store/uiStore'
import AdminOperationsPage from './AdminOperationsPage'

vi.mock('../../hooks/useToast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }))
vi.mock('../../hooks/useGovernorates', () => ({
  useGovernorates: () => ({ options: [{ key: 'cairo', code: 'cairo', value: 'Cairo', label: 'Cairo' }] }),
}))
vi.mock('../../shared/api/services/adminService', () => ({
  adminService: {
    getReportCounters: vi.fn(), getNoQuoteRfqs: vi.fn(), getDealLog: vi.fn(), getSectors: vi.fn(), exportDealsCsv: vi.fn(),
  },
}))

const page = (items) => ({ items, pageNumber: 1, pageSize: 20, totalCount: items.length, totalPages: 1, hasPreviousPage: false, hasNextPage: false })

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><MemoryRouter><AdminOperationsPage /></MemoryRouter></QueryClientProvider>)
}

describe.each([
  ['en', 'Pending verifications', 'RFQs with no quote', 'Deal log', 'Export CSV', 'Confirmed'],
  ['ar', 'طلبات توثيق منتظرة', 'طلبات تسعير بدون عروض', 'سجل الصفقات', 'تصدير CSV', 'مؤكد'],
])('AdminOperationsPage (%s)', (lang, pending, noQuoteTitle, logTitle, exportLabel, confirmed) => {
  beforeEach(() => {
    vi.clearAllMocks()
    useUIStore.setState({ language: lang })
    adminService.getReportCounters.mockResolvedValue({
      newRfqs: 4, newRfqsWindowDays: 7, dealsByStatus: { Confirmed: 2 }, pendingVerifications: 3, openDisputes: 1, noQuoteRfqs: 1, noQuoteThresholdHours: 24,
    })
    adminService.getSectors.mockResolvedValue([{ id: 's', code: 'TEXTILES', nameAr: 'منسوجات', nameEn: 'Textiles', isOpen: true }])
    adminService.getNoQuoteRfqs.mockResolvedValue({
      thresholdHours: 24,
      items: page([{ rfqId: 'r1', rfqNumber: 'RFQ-1', sectorCode: 'TEXTILES', sectorNameAr: 'منسوجات', sectorNameEn: 'Textiles', governorateCode: 'cairo', governorateName: 'Cairo', buyerTradeName: 'Buyer Co', ageHours: 30 }]),
    })
    adminService.getDealLog.mockResolvedValue({
      totalValue: 1000,
      items: page([{ dealId: 'd1', dealNumber: 'DZ-1', sectorCode: 'TEXTILES', sectorNameAr: 'منسوجات', sectorNameEn: 'Textiles', governorateCode: 'cairo', governorateName: 'Cairo', buyerTradeName: 'Buyer Co', supplierTradeName: 'Supplier Co', value: 1000, currency: 'EGP', status: 'Confirmed', createdAtUtc: '2026-12-01T10:00:00Z' }]),
    })
    adminService.exportDealsCsv.mockResolvedValue('csv')
    window.URL.createObjectURL = vi.fn(() => 'blob:x')
  })

  it('shows counters, the no-quote list and the deal log in the page language', async () => {
    mount()
    expect(await screen.findByText(pending)).toBeInTheDocument()
    expect(await screen.findByText(noQuoteTitle)).toBeInTheDocument()
    expect(screen.getByText(logTitle)).toBeInTheDocument()
    expect(await screen.findByText('RFQ-1')).toBeInTheDocument()
    expect(await screen.findByText('DZ-1')).toBeInTheDocument()
    expect(screen.getAllByText('Buyer Co').length).toBeGreaterThan(0)
    expect(screen.getAllByText(confirmed).length).toBeGreaterThan(0)
  })

  it('sends the deal-log filters with the CSV export', async () => {
    mount()
    await screen.findByText('DZ-1')
    await userEvent.click(screen.getByRole('button', { name: new RegExp(exportLabel) }))
    await waitFor(() => expect(adminService.exportDealsCsv).toHaveBeenCalledTimes(1))
    const params = adminService.exportDealsCsv.mock.calls[0][0]
    expect(Object.keys(params)).not.toContain('phone')
  })
})
