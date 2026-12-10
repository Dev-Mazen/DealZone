import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { adminService } from '../../shared/api/services/adminService'
import { catalogService } from '../../shared/api/services/catalogService'
import { useUIStore } from '../../store/uiStore'
import AdminCatalogPage from './AdminCatalogPage'

vi.mock('../../hooks/useToast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }))
vi.mock('../../shared/api/services/adminService', () => ({
  adminService: { getSectors: vi.fn(), getSpecTemplates: vi.fn(), setSectorOpen: vi.fn(), getClosedSectorDemand: vi.fn(), getAdminProducts: vi.fn() },
}))
vi.mock('../../shared/api/services/catalogService', () => ({
  catalogService: { getAdminCategories: vi.fn(), getUnits: vi.fn(), getMaterials: vi.fn() },
}))

function mount(url) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/admin/catalog" element={<AdminCatalogPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe.each([
  ['en', 'Sectors & categories', 'Sectors and categories', 'Units of Measure', 'Materials'],
  ['ar', 'القطاعات والتصنيفات', 'القطاعات والتصنيفات', 'وحدات القياس', 'الخامات'],
])('AdminCatalogPage (%s)', (lang, treeTab, treeTitle, unitsTab, materialsTab) => {
  beforeEach(() => {
    vi.clearAllMocks()
    useUIStore.setState({ language: lang })
    catalogService.getAdminCategories.mockResolvedValue([])
    catalogService.getUnits.mockResolvedValue([])
    adminService.getSectors.mockResolvedValue([])
    adminService.getSpecTemplates.mockResolvedValue([])
    adminService.getClosedSectorDemand.mockResolvedValue({ items: [], pageNumber: 1, pageSize: 20, totalCount: 0, totalPages: 0 })
    adminService.getAdminProducts.mockResolvedValue({ items: [], totalCount: 0 })
  })

  it('has one tree tab first (no separate sectors/categories tabs), then units, then products', async () => {
    mount('/admin/catalog')
    expect(await screen.findByRole('heading', { name: new RegExp(treeTitle) })).toBeInTheDocument()
    const tabs = screen.getAllByRole('button').filter((b) => b.className.includes('rounded-xl'))
    expect(tabs).toHaveLength(3)
    expect(tabs[0]).toHaveTextContent(treeTab)
    expect(tabs[1]).toHaveTextContent(unitsTab)
    expect(screen.queryByText(new RegExp(materialsTab))).toBeNull()
  })

  it.each(['sectors', 'categories', 'tree'])('the old link ?tab=%s opens the tree', async (tab) => {
    mount(`/admin/catalog?tab=${tab}`)
    expect(await screen.findByRole('heading', { name: new RegExp(treeTitle) })).toBeInTheDocument()
    expect(adminService.getSectors).toHaveBeenCalled()
  })

  it('?tab=units shows units instead of the tree', async () => {
    mount('/admin/catalog?tab=units')
    await screen.findAllByRole('button')
    expect(screen.queryByRole('heading', { name: new RegExp(treeTitle) })).toBeNull()
  })
})
