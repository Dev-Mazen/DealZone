import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { adminService } from '../../shared/api/services/adminService'
import { useUIStore } from '../../store/uiStore'
import AdminSectorsPage from './AdminSectorsPage'

vi.mock('../../hooks/useToast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }))
vi.mock('../../shared/api/services/adminService', () => ({
  adminService: { getSectors: vi.fn(), setSectorOpen: vi.fn(), getClosedSectorDemand: vi.fn(), getSectorOpenPreview: vi.fn(), getWaitingCompaniesCsv: vi.fn() },
}))

const rows = [
  { id: 't', code: 'TEXTILES', nameAr: 'منسوجات', nameEn: 'Textiles', isOpen: true, rfqCount: 4, distinctBuyers: 3, activeProducts: 7 },
  { id: 'm', code: 'METALS', nameAr: 'معادن', nameEn: 'Metals', isOpen: false, rfqCount: 2, distinctBuyers: 2, activeProducts: 0, waiting: { buyers: 5, buyersConsented: 3, suppliers: 2, suppliersConsented: 1 },
    demand: { waitingRfqs: 4, waitingRfqBuyers: 3, roughValue: 120000, rfqsWithoutBudget: 1, waitingProducts: 6, waitingProductSuppliers: 2 },
    lastChange: { isOpen: false, byEmail: 'admin@dealzone.test', atUtc: '2026-12-01T10:00:00Z' } },
]

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><AdminSectorsPage /></QueryClientProvider>)
}

describe.each([
  ['en', 'Metals', 'Open sector', 'Sector gate'],
  ['ar', 'معادن', 'افتح القطاع', 'فتح وقفل القطاعات'],
])('AdminSectorsPage (%s)', (lang, metals, openLabel, title) => {
  beforeEach(() => {
    vi.clearAllMocks()
    useUIStore.setState({ language: lang })
    adminService.getSectors.mockResolvedValue(rows)
    adminService.getClosedSectorDemand.mockResolvedValue({ items: [], pageNumber: 1, pageSize: 20, totalCount: 0, totalPages: 0 })
    adminService.setSectorOpen.mockResolvedValue({ ...rows[1], isOpen: true })
    adminService.getSectorOpenPreview.mockResolvedValue({ companiesToNotify: 4, buyersToNotify: 3, suppliersToNotify: 1, waitingRfqs: 4, waitingProducts: 6 })
  })

  it('shows waiting requests with their rough value, waiting products and who last changed the sector', async () => {
    mount()
    expect(await screen.findByTestId('waiting-rfqs-METALS')).toHaveTextContent(/4/)
    expect(screen.getByTestId('waiting-rfqs-METALS')).toHaveTextContent(/120/)
    expect(screen.getByTestId('waiting-products-METALS')).toHaveTextContent('6')
    expect(screen.getByTestId('waiting-rfqs-TEXTILES')).toHaveTextContent('—')
    expect(screen.getByTestId('last-change-METALS')).toHaveTextContent('admin@dealzone.test')
  })

  it('the open confirm dialog says how many companies will be notified, and Confirm waits for it', async () => {
    mount()
    await screen.findAllByText(metals)
    await userEvent.click(screen.getByRole('button', { name: openLabel }))
    const text = await screen.findByTestId('open-preview')
    await waitFor(() => expect(text).toHaveTextContent(lang === 'en' ? /4 companies will be notified \(3 buyers, 1 suppliers\)/ : /هيتبعت إشعار لـ ٤|هيتبعت إشعار لـ 4/))
    expect(adminService.getSectorOpenPreview).toHaveBeenCalledWith('m')
  })

  it('offers a CSV export for a closed sector only', async () => {
    adminService.getWaitingCompaniesCsv.mockResolvedValue(new Blob(['x']))
    URL.createObjectURL = vi.fn(() => 'blob:x')
    URL.revokeObjectURL = vi.fn()
    mount()
    await screen.findAllByText(metals)
    expect(screen.queryByTestId('export-csv-TEXTILES')).toBeNull()
    await userEvent.click(screen.getByTestId('export-csv-METALS'))
    await waitFor(() => expect(adminService.getWaitingCompaniesCsv).toHaveBeenCalledWith('m'))
  })

  it('shows waiting buyers and suppliers (with consent) for a closed sector only', async () => {
    mount()
    expect(await screen.findByTestId('waiting-buyers-METALS')).toHaveTextContent(/5.*3/)
    expect(screen.getByTestId('waiting-suppliers-METALS')).toHaveTextContent(/2.*1/)
    expect(screen.getByTestId('waiting-buyers-TEXTILES')).toHaveTextContent('—')
  })

  it('lists sectors with their demand in the page language', async () => {
    mount()
    expect((await screen.findAllByText(metals)).length).toBeGreaterThan(0)
    expect(screen.getByText(title)).toBeInTheDocument()
  })

  it('asks for confirmation before opening, then calls the API', async () => {
    mount()
    await screen.findAllByText(metals)
    await userEvent.click(screen.getByRole('button', { name: openLabel }))
    expect(adminService.setSectorOpen).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: lang === 'en' ? 'Confirm' : 'تأكيد' }))
    await waitFor(() => expect(adminService.setSectorOpen).toHaveBeenCalledWith('m', true))
  })
})
