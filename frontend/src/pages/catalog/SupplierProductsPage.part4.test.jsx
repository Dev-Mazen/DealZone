import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { catalogService } from '../../shared/api/services/catalogService'
import SupplierProductsPage from './SupplierProductsPage'

const state = vi.hoisted(() => ({ language: 'en', verified: true }))
vi.mock('../../hooks/useTranslation', async (importOriginal) => {
  const actual = await importOriginal()
  const t = (key, params) => {
    let text = actual.getTranslation(key, state.language)
    Object.entries(params || {}).forEach(([k, v]) => { text = text.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v)) })
    return text
  }
  return { ...actual, useTranslation: () => ({ language: state.language, isRtl: state.language === 'ar', t }) }
})
vi.mock('../../hooks/usePermissions', () => ({ usePermissions: () => ({ isSupplier: true, isVerified: state.verified }) }))
vi.mock('../../hooks/useToast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }) }))
vi.mock('../../store/authStore', () => ({ useAuthStore: (sel) => sel({ user: { company: { id: 'c1', legalName: 'Fixture', sectorId: 'sec-1' } } }) }))
vi.mock('../../shared/api/services/catalogService', () => ({ catalogService: {
  getCategories: vi.fn(), getUnits: vi.fn(), getMyProducts: vi.fn(), getSectorTemplates: vi.fn(),
  createProduct: vi.fn(), updateProduct: vi.fn(), deleteProduct: vi.fn(),
} }))

const base = { categoryId: 'sec-1', nameAr: 'قطن', nameEn: 'Cotton', unit: 'm', pricingMode: 'Fixed', unitPrice: 10, currency: 'EGP',
  minimumOrderQuantity: 1, availableQuantity: 5, deliveryLeadTimeDays: 3, imageUrlsJson: null, priceUpdatedAtUtc: '2026-12-01T00:00:00Z' }
const live = { ...base, id: 'p-live', isActive: true, specValues: { material: 'cotton' } }
const archived = { ...base, id: 'p-arch', nameEn: 'Old', isActive: false }

const template = [{ sectorId: 'sec-1', fields: [{ key: 'material', labelEn: 'Material', labelAr: 'الخامة', options: [{ value: 'cotton', labelEn: 'Cotton fabric', labelAr: 'قطن' }] }] }]

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><MemoryRouter><SupplierProductsPage /></MemoryRouter></QueryClientProvider>)
}

beforeEach(() => {
  vi.clearAllMocks()
  state.verified = true
  catalogService.getCategories.mockResolvedValue([{ id: 'sec-1', nameAr: 'نسيج', nameEn: 'Textiles', isOpen: true }])
  catalogService.getUnits.mockResolvedValue([])
  catalogService.getSectorTemplates.mockResolvedValue(template)
  catalogService.getMyProducts.mockResolvedValue({ items: [live, archived], totalCount: 2 })
  catalogService.updateProduct.mockResolvedValue(archived)
})

describe.each(['en', 'ar'])('my products page (%s)', (language) => {
  const L = (en, ar) => (language === 'ar' ? ar : en)
  beforeEach(() => { state.language = language })

  it('restores an archived product with isActive: true', async () => {
    mount()
    fireEvent.click(await screen.findByRole('tab', { name: new RegExp(L('Archived', 'مؤرشف')) }))
    fireEvent.click(await screen.findByRole('button', { name: L('Restore', 'استرجاع') }))
    await waitFor(() => expect(catalogService.updateProduct).toHaveBeenCalled())
    const [id, payload] = catalogService.updateProduct.mock.calls[0]
    expect(id).toBe('p-arch')
    expect(payload.isActive).toBe(true)
  })

  it('shows real counts, spec chips with template labels, price date and a marketplace link', async () => {
    mount()
    const summary = await screen.findByTestId('products-summary')
    expect(within(summary).getAllByRole('definition').map((d) => d.textContent)).toEqual(['1', '1', '0'])
    expect(await screen.findByTestId('spec-chips')).toHaveTextContent(L('Cotton fabric', 'قطن'))
    expect(screen.getByTestId('price-updated')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: L('View in marketplace', 'شوفه في السوق') })).toHaveAttribute('href', '/marketplace/p-live')
  })

  it('shows the unverified banner with a verification link, and no marketplace link', async () => {
    state.verified = false
    mount()
    const banner = await screen.findByTestId('unverified-banner')
    expect(within(banner).getByRole('link')).toHaveAttribute('href', '/onboarding/verification')
    expect(screen.queryByRole('link', { name: L('View in marketplace', 'شوفه في السوق') })).not.toBeInTheDocument()
  })

  it('shows a page note when the company sector is closed', async () => {
    catalogService.getCategories.mockResolvedValue([{ id: 'sec-1', nameAr: 'نسيج', nameEn: 'Textiles', isOpen: false }])
    mount()
    expect(await screen.findByTestId('sector-closed-note')).toBeInTheDocument()
    expect(screen.queryByTestId('unverified-banner')).not.toBeInTheDocument()
  })
})
