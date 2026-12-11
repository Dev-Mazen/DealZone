import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { catalogService } from '../../shared/api/services/catalogService'
import { useUIStore } from '../../store/uiStore'
import { translations } from '../../hooks/useTranslation'
import ProductDetailPage from './ProductDetailPage'

const auth = vi.hoisted(() => ({ user: null, perms: {} }))
vi.mock('../../hooks/usePermissions', () => ({ usePermissions: () => auth.perms }))
vi.mock('../../store/authStore', () => ({ useAuthStore: (selector) => selector({ user: auth.user, isAuthenticated: !!auth.user }) }))
vi.mock('../../hooks/useRequireVerified', () => ({ useRequireVerified: () => ({ requireVerified: () => true }) }))
vi.mock('../../hooks/useFeatureFlags', async (orig) => ({ ...(await orig()), useFeatureFlags: () => ({ isEnabled: () => true, flags: {} }) }))
vi.mock('../../hooks/useGovernorates', () => ({ useGovernorates: () => ({ place: (x) => x }) }))
vi.mock('../../hooks/useLabels', () => ({ useUnitLabel: () => (u) => u }))
vi.mock('../../components/catalog/DirectPurchaseModal', () => ({ default: () => null }))
vi.mock('../../components/negotiations/NegotiationOfferModal', () => ({ default: () => null }))
vi.mock('../../shared/api/services/catalogService', () => ({ catalogService: {
  getProduct: vi.fn(), getCategories: vi.fn(), getSectorTemplates: vi.fn(),
} }))

const categories = [{ id: 'tex', code: 'TEXTILES', nameAr: 'منسوجات', nameEn: 'Textiles', parentCategoryId: null, subCategories: [] }]
const templates = [{ sectorId: 'tex', fields: [
  { key: 'material', type: 'select', labelEn: 'Material', labelAr: 'الخامة', options: [{ value: 'cotton', labelEn: 'Cotton', labelAr: 'قطن' }] },
  { key: 'gsm', type: 'number', labelEn: 'Weight (GSM)', labelAr: 'الوزن' },
] }]
const base = { id: 'p1', categoryId: 'tex', categoryNameEn: 'Textiles', categoryNameAr: 'منسوجات', nameEn: 'Cotton jersey', nameAr: 'جيرسيه قطن',
  descriptionEn: 'Soft cotton', descriptionAr: 'قطن ناعم', unit: 'm', currency: 'EGP', unitPrice: 50, pricingMode: 1, availableQuantity: 900,
  minimumOrderQuantity: 100, deliveryLeadTimeDays: 7, priceUpdatedAtUtc: '2026-12-01T00:00:00Z',
  supplierCompanyId: 's1', supplierCompanyName: 'Nile Mills', supplierIsVerified: true, supplierRating: 4.5, supplierGovernorate: 'Giza',
  specValues: { material: 'cotton', gsm: '180' },
  // contact fields must never be rendered, even if an API leaked them
  supplierPhone: '01000000000', supplierWhatsApp: '01111111111', supplierAddress: '7 Secret St' }

function renderAt() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><MemoryRouter initialEntries={['/marketplace/p1']}>
    <Routes><Route path="/marketplace/:id" element={<ProductDetailPage />} /></Routes>
  </MemoryRouter></QueryClientProvider>)
}

describe.each(['en', 'ar'])('product detail page (%s)', (lang) => {
  const tr = (k) => translations[lang][k]
  beforeEach(() => {
    vi.clearAllMocks()
    useUIStore.setState({ language: lang })
    auth.user = { company: { id: 'buyer-co' } }
    auth.perms = { isBuyer: true }
    catalogService.getProduct.mockResolvedValue(base)
    catalogService.getCategories.mockResolvedValue(categories)
    catalogService.getSectorTemplates.mockResolvedValue(templates)
  })

  it('shows name, price date, stock, MOQ, lead time, description in the current language and template-labelled specs', async () => {
    renderAt()
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(lang === 'ar' ? 'جيرسيه قطن' : 'Cotton jersey')
    expect(screen.getByTestId('price-updated')).toBeInTheDocument()
    expect(screen.getByTestId('product-facts').textContent).toMatch(/900/)
    expect(screen.getByText(lang === 'ar' ? 'قطن ناعم' : 'Soft cotton')).toBeInTheDocument()
    const specs = screen.getByTestId('spec-table').textContent
    expect(specs).toContain(lang === 'ar' ? 'الخامة' : 'Material')
    expect(specs).toContain(lang === 'ar' ? 'قطن' : 'Cotton')
    expect(specs).not.toContain('cotton')
  })

  it('shows only the public supplier fields, never contact details', async () => {
    renderAt()
    await screen.findByRole('heading', { level: 1 })
    expect(screen.getByText('Nile Mills')).toBeInTheDocument()
    expect(screen.getByText(tr('sidebar.verified'))).toBeInTheDocument()
    expect(screen.getByTestId('supplier-rating')).toHaveTextContent('4.5')
    const text = document.body.textContent
    for (const secret of ['01000000000', '01111111111', '7 Secret St']) expect(text).not.toContain(secret)
    expect(text).not.toMatch(/request a quote|اطلب عرض سعر/i)
  })

  it('a fixed product offers "Request order" and no negotiate button', async () => {
    renderAt()
    await screen.findByRole('heading', { level: 1 })
    expect(screen.getByRole('button', { name: tr('marketplace.requestOrder') })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: tr('marketplace.makeOffer') })).toBeNull()
  })

  it('a negotiable product offers "Make an offer" and no order button', async () => {
    catalogService.getProduct.mockResolvedValue({ ...base, pricingMode: 2, unitPrice: null })
    renderAt()
    await screen.findByRole('heading', { level: 1 })
    expect(screen.getByRole('button', { name: tr('marketplace.makeOffer') })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: tr('marketplace.requestOrder') })).toBeNull()
  })

  it('guests get a log-in link instead of order buttons', async () => {
    auth.user = null; auth.perms = {}
    renderAt()
    expect(await screen.findByRole('link', { name: tr('marketplace.logInToBuy') })).toHaveAttribute('href', '/login')
    expect(screen.queryByRole('button', { name: tr('marketplace.requestOrder') })).toBeNull()
  })

  it('shows "not available" with a way back on 404', async () => {
    catalogService.getProduct.mockRejectedValue({ response: { status: 404 } })
    renderAt()
    expect(await screen.findByText(tr('marketplace.detail.notAvailable'))).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: tr('marketplace.detail.back') })[0]).toHaveAttribute('href', '/marketplace')
  })

  it('shows an error with retry on other failures', async () => {
    catalogService.getProduct.mockRejectedValue({ response: { status: 500 } })
    renderAt()
    expect(await screen.findByText(tr('marketplace.detail.loadError'))).toBeInTheDocument()
    expect(screen.getByRole('button', { name: tr('myOffers.retry') })).toBeInTheDocument()
  })
})
