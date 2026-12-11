import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { catalogService } from '../../shared/api/services/catalogService'
import { useUIStore } from '../../store/uiStore'
import { translations } from '../../hooks/useTranslation'
import SupplierProductsPage from './SupplierProductsPage'

const auth = vi.hoisted(() => ({ user: { company: { id: 'c1', sectorId: 'tex' } } }))
vi.mock('../../hooks/usePermissions', () => ({ usePermissions: () => ({ isSupplier: true, isVerified: true }) }))
vi.mock('../../hooks/useToast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }) }))
vi.mock('../../store/authStore', () => ({ useAuthStore: (selector) => selector({ user: auth.user, isAuthenticated: true }) }))
vi.mock('../../shared/api/services/catalogService', () => ({ catalogService: {
  getCategories: vi.fn(), getUnits: vi.fn(), getMyProducts: vi.fn(), getSectorTemplates: vi.fn(),
  createProduct: vi.fn(), updateProduct: vi.fn(), deleteProduct: vi.fn(),
} }))

const categories = [{ id: 'tex', code: 'TEXTILES', nameAr: 'منسوجات', nameEn: 'Textiles', isOpen: true, parentCategoryId: null, subCategories: [] }]
const templates = [{ sectorId: 'tex', sectorCode: 'TEXTILES', isOpen: true,
  wording: { itemNounAr: 'قماش', itemNounEn: 'Fabric' },
  fields: [{ key: 'material', type: 'select', labelEn: 'Material', labelAr: 'الخامة', options: [{ value: 'cotton', labelEn: 'Cotton', labelAr: 'قطن' }] }] }]
const product = { id: 'p1', categoryId: 'tex', nameAr: 'جيرسيه', nameEn: '', sku: 'X', unit: 'm', pricingMode: 1, unitPrice: 50, minimumOrderQuantity: 10,
  availableQuantity: 5, deliveryLeadTimeDays: 3, imageUrlsJson: null, isActive: true, specValues: { material: 'cotton' } }

async function openEdit(lang) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  render(<QueryClientProvider client={client}><MemoryRouter><SupplierProductsPage /></MemoryRouter></QueryClientProvider>)
  fireEvent.click(await screen.findByRole('button', { name: lang === 'ar' ? 'تعديل' : 'Edit' }))
  return screen.findByRole('dialog')
}

describe.each(['en', 'ar'])('product form (%s)', (lang) => {
  const tr = (k) => translations[lang][k]
  beforeEach(() => {
    vi.clearAllMocks()
    useUIStore.setState({ language: lang })
    catalogService.getCategories.mockResolvedValue(categories)
    catalogService.getUnits.mockResolvedValue([{ code: 'm', nameAr: 'متر', nameEn: 'Metre', symbolAr: 'م', symbolEn: 'm' }])
    catalogService.getMyProducts.mockResolvedValue({ items: [product], totalCount: 1 })
    catalogService.getSectorTemplates.mockResolvedValue(templates)
  })

  it('says exactly what the buyer will see and do for each pricing option', async () => {
    const dialog = await openEdit(lang)
    const fixed = within(dialog).getByRole('radio', { name: new RegExp(tr('supplierProducts.fixedPrice')) })
    expect(fixed).toHaveTextContent(tr('supplierProducts.pricingFixedHint'))
    const nego = within(dialog).getAllByRole('radio').find((r) => r !== fixed)
    expect(nego).toHaveTextContent(tr('supplierProducts.pricingNegotiableHint'))
    expect(dialog.textContent).not.toMatch(/buy now|شراء فوري/i)
  })

  it('explains the key fields', async () => {
    const dialog = await openEdit(lang)
    for (const k of ['helpUnit', 'helpMoq', 'helpStock', 'helpLeadTime', 'helpPrice', 'helpName']) {
      expect(dialog.textContent).toContain(tr(`supplierProducts.${k}`))
    }
  })

  it('has a Preview tab for small screens that switches what is shown', async () => {
    const dialog = await openEdit(lang)
    const preview = within(dialog).getByTestId('product-preview')
    expect(preview.className).toMatch(/\bhidden\b/)
    const tabPreview = within(dialog).getByRole('tab', { name: tr('supplierProducts.tabPreview') })
    expect(tabPreview).toHaveAttribute('aria-selected', 'false')
    fireEvent.click(tabPreview)
    expect(tabPreview).toHaveAttribute('aria-selected', 'true')
    expect(preview.className).not.toMatch(/\bhidden\b/)
    fireEvent.click(within(dialog).getByRole('tab', { name: tr('supplierProducts.tabDetails') }))
    expect(preview.className).toMatch(/\bhidden\b/)
  })

  it('the preview is the marketplace card component, showing the form values', async () => {
    const dialog = await openEdit(lang)
    const card = within(within(dialog).getByTestId('product-preview')).getByRole('article')
    expect(card).toHaveTextContent(lang === 'ar' ? 'جيرسيه' : tr('supplierProducts.productNameAppearsHere'))
    expect(within(card).getByTestId('spec-chips')).toHaveTextContent(lang === 'ar' ? 'قطن' : 'Cotton')
    expect(within(card).queryByRole('button')).toBeNull()
  })

  it('suggests a name from the filled specs into the empty name only', async () => {
    const dialog = await openEdit(lang)
    fireEvent.click(within(dialog).getByTestId('suggest-name'))
    expect(document.getElementById('pf-nameEn')).toHaveValue('Fabric Cotton')
    expect(document.getElementById('pf-nameAr')).toHaveValue('جيرسيه') // the typed name is kept
    expect(within(dialog).queryByTestId('suggest-name')).toBeNull() // nothing left to suggest
  })
})
