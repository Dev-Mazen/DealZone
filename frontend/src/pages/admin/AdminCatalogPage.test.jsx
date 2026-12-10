import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { adminService } from '../../shared/api/services/adminService'
import { catalogService } from '../../shared/api/services/catalogService'
import { useUIStore } from '../../store/uiStore'
import AdminCatalogPage from './AdminCatalogPage'

vi.mock('../../hooks/useToast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }))
vi.mock('../../shared/api/services/adminService', () => ({
  adminService: { getSectors: vi.fn(), setSectorOpen: vi.fn(), getClosedSectorDemand: vi.fn(), getAdminProducts: vi.fn() },
}))
vi.mock('../../shared/api/services/catalogService', () => ({
  catalogService: { getCategories: vi.fn(), getUnits: vi.fn(), getMaterials: vi.fn() },
}))

function mount(url) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}><AdminCatalogPage /></MemoryRouter>
    </QueryClientProvider>,
  )
}

describe.each([
  ['en', 'Sectors', 'Materials', 'Sector gate'],
  ['ar', 'القطاعات', 'الخامات', 'فتح وقفل القطاعات'],
])('AdminCatalogPage (%s)', (lang, sectorsTab, materialsTab, gateTitle) => {
  beforeEach(() => {
    vi.clearAllMocks()
    useUIStore.setState({ language: lang })
    catalogService.getCategories.mockResolvedValue([])
    catalogService.getUnits.mockResolvedValue([])
    adminService.getSectors.mockResolvedValue([])
    adminService.getClosedSectorDemand.mockResolvedValue({ items: [], pageNumber: 1, pageSize: 20, totalCount: 0, totalPages: 0 })
    adminService.getAdminProducts.mockResolvedValue({ items: [], totalCount: 0 })
  })

  it('opens on the sectors tab by default, first in the tab list, with no materials tab', async () => {
    mount('/admin/catalog')
    expect(await screen.findByText(gateTitle)).toBeInTheDocument()
    const tabs = screen.getAllByRole('button').filter((b) => b.className.includes('rounded-xl'))
    expect(tabs[0]).toHaveTextContent(sectorsTab)
    expect(screen.queryByText(new RegExp(materialsTab))).toBeNull()
    expect(catalogService.getMaterials).not.toHaveBeenCalled()
  })

  it('?tab=categories shows categories instead of the sectors gate', async () => {
    mount('/admin/catalog?tab=categories')
    await screen.findAllByRole('button')
    expect(screen.queryByText(gateTitle)).toBeNull()
  })
})
