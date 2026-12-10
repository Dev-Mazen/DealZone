import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { catalogService } from '../../shared/api/services/catalogService'
import { useUIStore } from '../../store/uiStore'
import { translations } from '../../hooks/useTranslation'
import SupplierProductsPage from './SupplierProductsPage'

const auth = vi.hoisted(() => ({ user: null }))
vi.mock('../../hooks/usePermissions', () => ({ usePermissions: () => ({ isSupplier: true, isVerified: true }) }))
vi.mock('../../hooks/useToast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }) }))
vi.mock('../../store/authStore', () => ({ useAuthStore: (selector) => selector({ user: auth.user, isAuthenticated: true }) }))
vi.mock('../../shared/api/services/catalogService', () => ({ catalogService: {
  getCategories: vi.fn(), getUnits: vi.fn(), getMyProducts: vi.fn(), getSectorTemplates: vi.fn(),
  createProduct: vi.fn(), updateProduct: vi.fn(), deleteProduct: vi.fn(),
} }))

const categories = [
  { id: 'tex', code: 'TEXTILES', nameAr: 'منسوجات', nameEn: 'Textiles', isOpen: true, parentCategoryId: null, subCategories: [] },
  { id: 'met', code: 'METALS', nameAr: 'معادن', nameEn: 'Metals', isOpen: false, parentCategoryId: null, subCategories: [
    { id: 'met-steel', parentCategoryId: 'met', nameAr: 'صلب', nameEn: 'Steel', subCategories: [] },
  ] },
  { id: 'foo', code: 'FOOD', nameAr: 'مدخلات غذائية', nameEn: 'Food inputs', isOpen: false, parentCategoryId: null, subCategories: [] },
]
const templates = [
  { sectorId: 'tex', sectorCode: 'TEXTILES', isOpen: true, fields: [], wording: { namePlaceholderAr: 'قماش جيرسيه قطن', namePlaceholderEn: 'Cotton jersey fabric', specsPlaceholderAr: 'الخامة والوزن', specsPlaceholderEn: 'Material and weight' } },
  { sectorId: 'met', sectorCode: 'METALS', isOpen: false, fields: [], wording: { namePlaceholderAr: 'حديد تسليح', namePlaceholderEn: 'Rebar', specsPlaceholderAr: 'الدرجة والأبعاد', specsPlaceholderEn: 'Grade and dimensions' } },
  { sectorId: 'foo', sectorCode: 'FOOD', isOpen: false, fields: [] }, // no wording: neutral texts
]
const product = { id: 'p1', categoryId: 'met', nameAr: 'حديد', nameEn: 'Iron', sku: 'X', unit: 'ton', pricingMode: 'Fixed', unitPrice: 5, minimumOrderQuantity: 1, availableQuantity: 1, deliveryLeadTimeDays: 1, imageUrlsJson: null, isActive: true }

async function openNewProduct(lang) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  render(<QueryClientProvider client={client}><MemoryRouter><SupplierProductsPage /></MemoryRouter></QueryClientProvider>)
  await screen.findByRole('button', { name: lang === 'ar' ? 'تعديل' : 'Edit' })
  fireEvent.click(screen.getByRole('button', { name: lang === 'ar' ? translations.ar['supplierProducts.newProduct'] : 'New product' }))
  await screen.findByRole('dialog')
}

describe.each(['en', 'ar'])('product form follows the company sector (%s)', (lang) => {
  beforeEach(() => {
    vi.clearAllMocks()
    useUIStore.setState({ language: lang })
    catalogService.getCategories.mockResolvedValue(categories)
    catalogService.getUnits.mockResolvedValue([{ code: 'ton', nameAr: 'طن', nameEn: 'Tonne' }])
    catalogService.getMyProducts.mockResolvedValue({ items: [product], totalCount: 1 })
    catalogService.getSectorTemplates.mockResolvedValue(templates)
  })

  it('shows the company sector as a read-only chip, with the sector wording and the "saved until it opens" note', async () => {
    auth.user = { company: { id: 'c1', sectorId: 'met' } }
    await openNewProduct(lang)
    expect(await screen.findByTestId('sector-chip')).toHaveTextContent(lang === 'ar' ? 'معادن' : 'Metals')
    expect(screen.getByTestId('closed-sector-products-note')).toHaveTextContent(translations[lang]['supplierProducts.sectorClosedSaved'])
    expect(document.getElementById('pf-nameAr')).toHaveAttribute('placeholder', 'حديد تسليح')
    expect(document.getElementById('pf-nameEn')).toHaveAttribute('placeholder', 'Rebar')
    // only the company's sector (and its sub-categories) can be chosen, never another sector
    const select = document.getElementById('pf-categoryId')
    const labels = Array.from(select.querySelectorAll('option')).map((o) => o.textContent)
    expect(labels.join('|')).not.toMatch(/Textiles|منسوجات|Food|غذائية/)
    expect(labels.join('|')).toMatch(lang === 'ar' ? /صلب/ : /Steel/)
    expect(screen.getByRole('dialog').textContent).not.toMatch(/قماش|fabric/i)
  })

  it('a sector with no sub-categories is preselected and needs no category picker', async () => {
    auth.user = { company: { id: 'c1', sectorId: 'foo' } }
    await openNewProduct(lang)
    expect(await screen.findByTestId('sector-chip')).toHaveTextContent(lang === 'ar' ? 'مدخلات غذائية' : 'Food inputs')
    expect(document.getElementById('pf-categoryId')).toBeNull()
    // no wording in the template: the neutral placeholder is used
    expect(document.getElementById('pf-nameAr')).toHaveAttribute('placeholder', translations[lang]['sectorWording.namePlaceholder'])
  })

  it('a company with no sector keeps the full category picker', async () => {
    auth.user = { company: { id: 'c1' } }
    await openNewProduct(lang)
    expect(screen.queryByTestId('sector-chip')).toBeNull()
    expect(document.getElementById('pf-categoryId')).not.toBeNull()
  })
})
