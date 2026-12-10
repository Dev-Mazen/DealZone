import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { companyService } from '../../shared/api/services/companyService'
import { catalogService } from '../../shared/api/services/catalogService'
import { useUIStore } from '../../store/uiStore'
import { useAuthStore } from '../../store/authStore'
import SupplierDirectoryPage from './SupplierDirectoryPage'

vi.mock('../../shared/api/services/companyService', () => ({ companyService: { getSuppliers: vi.fn() } }))
vi.mock('../../shared/api/services/catalogService', () => ({ catalogService: { getCategories: vi.fn() } }))
vi.mock('../../hooks/useGovernorates', () => ({ useGovernorates: () => ({ options: [], label: (v) => v }) }))
vi.mock('../../hooks/usePermissions', () => ({ usePermissions: () => ({ isBuyer: true }) }))
vi.mock('../../hooks/useLabels', () => ({ useSectorLabel: () => (v) => v }))

const categories = [
  { id: 't', code: 'TEXTILES', nameAr: 'منسوجات', nameEn: 'Textiles', isOpen: true, isMarketplaceAllowed: true, subCategories: [] },
  { id: 'm', code: 'METALS', nameAr: 'معادن', nameEn: 'Metals', isOpen: false, isMarketplaceAllowed: true, subCategories: [] },
]
const supplier = { id: 's1', tradeName: 'Cotton Co', industrySector: 'Textiles', city: 'Giza', governorate: 'Giza', reviewCount: 0, profile: {} }

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter><SupplierDirectoryPage /></MemoryRouter>
    </QueryClientProvider>
  )
}

describe.each([
  ['en', 'Metals', 'Coming soon', 'This sector is not open yet. Submit your request and we\'ll contact you.', 'Submit a request'],
  ['ar', 'معادن', 'قريباً', 'القطاع ده لسه ما اتفتحش، سجّل طلبك وهنتواصل معاك', 'سجّل طلبك'],
])('SupplierDirectoryPage closed sector (%s)', (lang, metals, soon, message, cta) => {
  beforeEach(() => {
    vi.clearAllMocks()
    useUIStore.setState({ language: lang })
    useAuthStore.setState({ isAuthenticated: true })
    catalogService.getCategories.mockResolvedValue(categories)
    companyService.getSuppliers.mockResolvedValue({ items: [supplier], totalCount: 1, totalPages: 1 })
  })

  it('lists the closed sector as coming soon, and an open sector shows its suppliers', async () => {
    mount()
    expect(await screen.findByRole('option', { name: `${metals} (${soon})` })).toBeInTheDocument()
    expect(await screen.findByText('Cotton Co')).toBeInTheDocument()
  })

  it('shows no suppliers for a closed sector: only the message and a request button', async () => {
    mount()
    await screen.findByText('Cotton Co')
    companyService.getSuppliers.mockClear()
    await userEvent.selectOptions(screen.getAllByRole('combobox')[0], 'METALS')
    expect(await screen.findByText(message)).toBeInTheDocument()
    expect(screen.queryByText('Cotton Co')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: cta })).toHaveAttribute('href', '/rfqs/create?catId=m')
    expect(companyService.getSuppliers).not.toHaveBeenCalled()
  })

  it('a visitor with no account gets register-as-buyer/supplier and the sector page link instead (no data is collected)', async () => {
    useAuthStore.setState({ isAuthenticated: false })
    mount()
    await screen.findByText('Cotton Co')
    await userEvent.selectOptions(screen.getAllByRole('combobox')[0], 'METALS')
    expect(await screen.findByText(message)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: lang === 'en' ? 'Register as a buyer' : 'سجّل كمشتري' })).toHaveAttribute('href', '/register?type=buyer')
    expect(screen.getByRole('link', { name: lang === 'en' ? 'Register as a supplier' : 'سجّل كمورد' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: lang === 'en' ? 'About this sector' : 'اعرف أكتر عن القطاع' })).toHaveAttribute('href', '/sectors/METALS')
    expect(screen.queryByRole('link', { name: cta })).not.toBeInTheDocument()
  })
})
