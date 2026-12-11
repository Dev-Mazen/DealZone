import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { catalogService } from '../../shared/api/services/catalogService'
import { useUIStore } from '../../store/uiStore'
import { translations } from '../../hooks/useTranslation'
import MarketplacePage, { buildProductQuery } from './MarketplacePage'
import { getPricing } from '../../components/catalog/ProductCard'

const auth = vi.hoisted(() => ({ user: null, perms: {} }))
vi.mock('../../hooks/usePermissions', () => ({ usePermissions: () => auth.perms }))
vi.mock('../../store/authStore', () => ({ useAuthStore: (selector) => selector({ user: auth.user, isAuthenticated: !!auth.user }) }))
vi.mock('../../hooks/useRequireVerified', () => ({ useRequireVerified: () => ({ requireVerified: () => true }) }))
vi.mock('../../hooks/useFeatureFlags', async (orig) => ({
  ...(await orig()),
  useFeatureFlags: () => ({ isEnabled: () => true, flags: {} }),
}))
vi.mock('../../hooks/useGovernorates', () => ({ useGovernorates: () => ({ place: (x) => x }) }))
vi.mock('../../hooks/useLabels', () => ({ useUnitLabel: () => (u) => u }))
vi.mock('../../components/catalog/DirectPurchaseModal', () => ({ default: () => null }))
vi.mock('../../components/negotiations/NegotiationOfferModal', () => ({ default: () => null }))
vi.mock('../../shared/api/services/catalogService', () => ({ catalogService: {
  getCategories: vi.fn(), getSectorTemplates: vi.fn(), getProducts: vi.fn(), getUnits: vi.fn(),
} }))

const categories = [{ id: 'tex', code: 'TEXTILES', nameAr: 'منسوجات', nameEn: 'Textiles', isOpen: true, parentCategoryId: null, subCategories: [] }]
const templates = [{ sectorId: 'tex', sectorCode: 'TEXTILES', isOpen: true, fields: [
  { key: 'material', type: 'select', filterable: true, labelEn: 'Material', labelAr: 'الخامة', options: [{ value: 'cotton', labelEn: 'Cotton', labelAr: 'قطن' }] },
  { key: 'gsm', type: 'number', filterable: true, labelEn: 'Weight (GSM)', labelAr: 'الوزن (جم/م٢)' },
] }]
const base = { categoryId: 'tex', categoryNameEn: 'Textiles', categoryNameAr: 'منسوجات', unit: 'm', currency: 'EGP', minimumOrderQuantity: 0, deliveryLeadTimeDays: 0,
  supplierCompanyId: 's1', supplierCompanyName: 'Nile Mills', supplierIsVerified: true, supplierRating: 4.5 }
const fixed = { ...base, id: 'f1', nameEn: 'Cotton jersey', nameAr: 'جيرسيه قطن', pricingMode: 1, unitPrice: 50, priceUpdatedAtUtc: '2026-12-01T00:00:00Z', specValues: { material: 'cotton', gsm: '180' } }
const nego = { ...base, id: 'n1', nameEn: 'Denim', nameAr: 'دنيم', pricingMode: 2, unitPrice: null }
const noPrice = { ...base, id: 'x1', nameEn: 'Mystery', nameAr: 'غامض', pricingMode: 1, unitPrice: null }

function renderPage(url = '/marketplace') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[url]}><MarketplacePage /></MemoryRouter></QueryClientProvider>)
}

describe('pricing rule', () => {
  it('badge, filter and actions use one rule from pricingMode', () => {
    expect(getPricing(fixed).kind).toBe('fixed')
    expect(getPricing(nego).kind).toBe('negotiable')
    expect(getPricing(noPrice).kind).toBe('onRequest')
    expect(getPricing(noPrice).isNegotiable).toBe(false)
  })
})

describe('server query', () => {
  it('sends pricing, sort and paging to the server', () => {
    expect(buildProductQuery({ pricing: 'FIXED', sort: 'priceAsc', pageNumber: 2 })).toMatchObject({ pricingMode: 1, sortBy: 'price', sortDescending: false, pageNumber: 2, pageSize: 12 })
    expect(buildProductQuery({ pricing: 'NEGOTIABLE', sort: 'priceDesc' })).toMatchObject({ pricingMode: 2, sortBy: 'price', sortDescending: true })
    expect(buildProductQuery({}).pricingMode).toBeUndefined()
    expect(buildProductQuery({ sort: 'newest' })).toMatchObject({ sortDescending: true })
  })
})

describe.each(['en', 'ar'])('marketplace page (%s)', (lang) => {
  const tr = (k) => translations[lang][k]
  beforeEach(() => {
    vi.clearAllMocks()
    useUIStore.setState({ language: lang })
    auth.user = { company: { id: 'buyer-co' } }
    auth.perms = { isBuyer: true, isSupplier: false, isSystemAdmin: false }
    catalogService.getCategories.mockResolvedValue(categories)
    catalogService.getSectorTemplates.mockResolvedValue(templates)
    catalogService.getProducts.mockResolvedValue({ items: [fixed, nego, noPrice], totalCount: 30, pageNumber: 1, totalPages: 3 })
  })

  it('shows the real total, supplier info, template-labelled spec chips and the price date', async () => {
    renderPage()
    const cards = await screen.findAllByRole('article')
    expect(cards).toHaveLength(3)
    expect(screen.getByTestId('results-count')).toHaveTextContent('30')
    const first = within(cards[0])
    expect(first.getByText('Nile Mills')).toBeInTheDocument()
    expect(first.getByText(tr('sidebar.verified'))).toBeInTheDocument()
    expect(first.getByTestId('supplier-rating')).toHaveTextContent('4.5')
    const chips = first.getByTestId('spec-chips').textContent
    expect(chips).toContain(lang === 'ar' ? 'الخامة' : 'Material')
    expect(chips).toContain(lang === 'ar' ? 'قطن' : 'Cotton') // option label, not the raw value
    expect(chips).not.toContain('cotton')
    expect(first.getByTestId('price-updated')).toBeInTheDocument()
    expect(within(cards[1]).queryByTestId('price-updated')).toBeNull()
  })

  it('offers "Request order" on fixed, "Make an offer" only on negotiable, and never a quote button', async () => {
    renderPage()
    const cards = await screen.findAllByRole('article')
    expect(within(cards[0]).getByRole('button', { name: tr('marketplace.requestOrder') })).toBeInTheDocument()
    expect(within(cards[0]).queryByRole('button', { name: tr('marketplace.makeOffer') })).toBeNull()
    expect(within(cards[1]).getByRole('button', { name: tr('marketplace.makeOffer') })).toBeInTheDocument()
    expect(within(cards[1]).queryByRole('button', { name: tr('marketplace.requestOrder') })).toBeNull()
    // a product with no usable price and not negotiable has no action button at all
    expect(within(cards[2]).queryAllByRole('button')).toHaveLength(0)
    expect(document.body.textContent).not.toMatch(/request a quote|اطلب عرض سعر/i)
  })

  it('cards link to the detail page', async () => {
    renderPage()
    const cards = await screen.findAllByRole('article')
    expect(within(cards[0]).getByRole('link', { name: lang === 'ar' ? 'جيرسيه قطن' : 'Cotton jersey' })).toHaveAttribute('href', '/marketplace/f1')
  })

  it('pricing filter and sort go to the server, and "show more" asks for the next page', async () => {
    renderPage()
    await screen.findAllByRole('article')
    fireEvent.click(screen.getByRole('button', { name: tr('marketplace.fixedPriceFilter') }))
    await waitFor(() => expect(catalogService.getProducts).toHaveBeenLastCalledWith(expect.objectContaining({ pricingMode: 1, pageNumber: 1 })))
    fireEvent.change(screen.getByTestId('sort-select'), { target: { value: 'priceAsc' } })
    await waitFor(() => expect(catalogService.getProducts).toHaveBeenLastCalledWith(expect.objectContaining({ pricingMode: 1, sortBy: 'price', sortDescending: false })))
    await screen.findAllByRole('article')
    fireEvent.click(screen.getByRole('button', { name: tr('marketplace.showMore') }))
    await waitFor(() => expect(catalogService.getProducts).toHaveBeenLastCalledWith(expect.objectContaining({ pageNumber: 2 })))
  })

  it('shows removable active-filter chips and clears them all', async () => {
    renderPage('/marketplace?pricing=NEGOTIABLE&q=denim')
    await screen.findAllByRole('article')
    const chips = screen.getByTestId('active-filters')
    expect(within(chips).getAllByRole('button').length).toBeGreaterThanOrEqual(3)
    fireEvent.click(within(chips).getByRole('button', { name: tr('marketplace.clearAll') }))
    await waitFor(() => expect(screen.queryByTestId('active-filters')).toBeNull())
  })

  it('explains how ordering works without implying we hold money', async () => {
    renderPage()
    await screen.findAllByRole('article')
    expect(screen.getAllByText(tr('marketplace.how.title')).length).toBeGreaterThan(0)
    expect(document.body.textContent).not.toMatch(/escrow|protection|حماية/i)
  })

  it('guests get a log-in link instead of order buttons', async () => {
    auth.user = null
    auth.perms = {}
    renderPage()
    const cards = await screen.findAllByRole('article')
    expect(within(cards[0]).getByRole('link', { name: tr('marketplace.logInToBuy') })).toHaveAttribute('href', '/login')
    expect(within(cards[0]).queryByRole('button')).toBeNull()
  })

  it('shows an error with retry', async () => {
    catalogService.getProducts.mockRejectedValue(new Error('x'))
    renderPage()
    expect(await screen.findByText(tr('marketplace.couldNotLoadProducts'))).toBeInTheDocument()
    expect(screen.getByRole('button', { name: tr('myOffers.retry') })).toBeInTheDocument()
  })
})
