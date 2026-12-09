import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { adminService } from '../../shared/api/services/adminService'
import { useUIStore } from '../../store/uiStore'
import ClosedSectorDemand from './ClosedSectorDemand'

vi.mock('../../shared/api/services/adminService', () => ({
  adminService: { getClosedSectorDemand: vi.fn() },
}))

const sectors = [
  { id: 'm', nameAr: 'معادن', nameEn: 'Metals' },
  { id: 'f', nameAr: 'أغذية', nameEn: 'Food' },
]
const page = (items, extra = {}) => ({ items, pageNumber: 1, pageSize: 20, totalCount: items.length, totalPages: 1, hasPreviousPage: false, hasNextPage: false, ...extra })
const row = {
  rfqId: 'r1', rfqNumber: 'RFQ-1', sectorId: 'm', sectorCode: 'METALS', sectorNameAr: 'معادن', sectorNameEn: 'Metals',
  materialName: 'Steel rebar', quantity: 12, unitCode: 'ton', unitNameAr: 'طن', unitNameEn: 'Ton', itemCount: 2,
  deliveryGovernorate: 'Giza', buyerTradeName: 'Nile Builders', submittedAtUtc: '2026-12-01T10:00:00Z',
}

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><ClosedSectorDemand sectors={sectors} /></QueryClientProvider>)
}

describe.each([
  ['en', 'Closed-sector demand', 'Metals', 'Ton', 'No requests yet for closed sectors.', 'Sector'],
  ['ar', 'الطلب على القطاعات المقفولة', 'معادن', 'طن', 'مفيش طلبات لسه على القطاعات المقفولة.', 'القطاع'],
])('ClosedSectorDemand (%s)', (lang, title, metals, unit, empty, sectorLabel) => {
  beforeEach(() => {
    vi.clearAllMocks()
    useUIStore.setState({ language: lang })
  })

  it('lists the demand with trade name, quantity and unit in the page language', async () => {
    adminService.getClosedSectorDemand.mockResolvedValue(page([row]))
    mount()
    expect(await screen.findByText('Nile Builders')).toBeInTheDocument()
    expect(screen.getByText(title)).toBeInTheDocument()
    expect(screen.getByText('Steel rebar')).toBeInTheDocument()
    expect(screen.getByText(new RegExp(unit))).toBeInTheDocument()
    expect(screen.getByText('Giza')).toBeInTheDocument()
    // no contact columns
    expect(screen.queryByText(/phone|email|هاتف|موبايل|بريد/i)).toBeNull()
  })

  it('sends the sector filter to the API', async () => {
    adminService.getClosedSectorDemand.mockResolvedValue(page([row]))
    mount()
    await screen.findByText('Nile Builders')
    await userEvent.selectOptions(screen.getByLabelText(sectorLabel), metals)
    await waitFor(() =>
      expect(adminService.getClosedSectorDemand).toHaveBeenLastCalledWith(expect.objectContaining({ sectorId: 'm', pageNumber: 1 })),
    )
  })

  it('shows an empty state', async () => {
    adminService.getClosedSectorDemand.mockResolvedValue(page([]))
    mount()
    expect(await screen.findByText(empty)).toBeInTheDocument()
  })

  it('pages through the list', async () => {
    adminService.getClosedSectorDemand.mockResolvedValue(page([row], { totalCount: 25, totalPages: 2, hasNextPage: true }))
    mount()
    await screen.findByText('Nile Builders')
    await userEvent.click(screen.getByRole('button', { name: lang === 'en' ? 'Next' : 'التالي' }))
    await waitFor(() =>
      expect(adminService.getClosedSectorDemand).toHaveBeenLastCalledWith(expect.objectContaining({ pageNumber: 2 })),
    )
  })
})
