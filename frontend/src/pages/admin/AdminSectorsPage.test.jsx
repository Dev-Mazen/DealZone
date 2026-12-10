import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { adminService } from '../../shared/api/services/adminService'
import { useUIStore } from '../../store/uiStore'
import AdminSectorsPage from './AdminSectorsPage'

vi.mock('../../hooks/useToast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }))
vi.mock('../../shared/api/services/adminService', () => ({
  adminService: { getSectors: vi.fn(), setSectorOpen: vi.fn(), getClosedSectorDemand: vi.fn() },
}))

const rows = [
  { id: 't', code: 'TEXTILES', nameAr: 'منسوجات', nameEn: 'Textiles', isOpen: true, rfqCount: 4, distinctBuyers: 3, activeProducts: 7 },
  { id: 'm', code: 'METALS', nameAr: 'معادن', nameEn: 'Metals', isOpen: false, rfqCount: 2, distinctBuyers: 2, activeProducts: 0, waiting: { buyers: 5, buyersConsented: 3, suppliers: 2, suppliersConsented: 1 } },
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
