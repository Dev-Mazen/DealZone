import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, within, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { catalogService } from '../../shared/api/services/catalogService'
import SupplierProductsPage from './SupplierProductsPage'

const locale = vi.hoisted(() => ({ language: 'en' }))
vi.mock('../../hooks/useTranslation', async (importOriginal) => {
  const actual = await importOriginal()
  // Real translations, language switched by the test (the page now reads every text from the i18n file).
  const t = (key, params) => {
    let text = actual.getTranslation(key, locale.language)
    Object.entries(params || {}).forEach(([k, v]) => { text = text.replace(new RegExp(`\{${k}\}`, 'g'), String(v)) })
    return text
  }
  return { ...actual, useTranslation: () => ({ language: locale.language, isRtl: locale.language === 'ar', t }) }
})
vi.mock('../../hooks/usePermissions', () => ({ usePermissions: () => ({ isSupplier: true, isVerified: true }) }))
vi.mock('../../hooks/useToast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }) }))
vi.mock('../../store/authStore', () => ({ useAuthStore: selector => selector({
  user: { company: { id: 'supplier-1', legalName: 'Fixture Supplier' } },
}) }))
vi.mock('../../shared/api/services/catalogService', () => ({ catalogService: {
  getCategories: vi.fn(), getUnits: vi.fn(), getMyProducts: vi.fn(), getSectorTemplates: vi.fn(),
  createProduct: vi.fn(), updateProduct: vi.fn(), deleteProduct: vi.fn(),
} }))

const product = {
  id: 'product-1', categoryId: 'category-1', nameAr: 'حديد تسليح', nameEn: 'Rebar',
  sku: 'RB-1', unit: 'ton', pricingMode: 'Fixed', unitPrice: 500, minimumOrderQuantity: 2,
  availableQuantity: 20, deliveryLeadTimeDays: 7, descriptionEn: 'Original description', imageUrlsJson: null, isActive: true,
}

async function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  render(<QueryClientProvider client={client}><MemoryRouter><SupplierProductsPage /></MemoryRouter></QueryClientProvider>)
  await screen.findByRole('button', { name: locale.language === 'ar' ? 'تعديل' : 'Edit' })
}

beforeEach(() => {
  vi.clearAllMocks()
  locale.language = 'en'
  catalogService.getCategories.mockResolvedValue([{ id: 'category-1', nameAr: 'معادن', nameEn: 'Metals' }])
  catalogService.getUnits.mockResolvedValue([{ code: 'ton', nameAr: 'طن', nameEn: 'Tonne' }])
  catalogService.getMyProducts.mockResolvedValue({ items: [product], totalCount: 1 })
  catalogService.updateProduct.mockResolvedValue(product)
  catalogService.createProduct.mockResolvedValue(product)
  catalogService.getSectorTemplates.mockResolvedValue([])
})

describe('product drawer initialization', () => {
  it.each(['en', 'ar'])('opens a pristine edit form and closes without discarding in %s', async language => {
    locale.language = language
    await mount()
    fireEvent.click(screen.getByRole('button', { name: language === 'ar' ? 'تعديل' : 'Edit' }))
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveAttribute('dir', language === 'ar' ? 'rtl' : 'ltr')
    expect(within(dialog).getByDisplayValue('Rebar')).toBeInTheDocument()
    expect(within(dialog).getByDisplayValue('Original description')).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: language === 'ar' ? 'إغلاق' : 'Close' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('tracks changes against the opening values and resets after discard/reopen', async () => {
    await mount()
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    fireEvent.change(document.getElementById('pf-nameEn'), { target: { value: 'Changed rebar' } })
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }))
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }))
    expect(document.getElementById('pf-nameEn')).toHaveValue('Changed rebar')
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }))
    fireEvent.click(screen.getByRole('button', { name: 'Discard', exact: true }))
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    expect(document.getElementById('pf-nameEn')).toHaveValue('Rebar')
    fireEvent.change(document.getElementById('pf-nameEn'), { target: { value: 'Temporary' } })
    fireEvent.change(document.getElementById('pf-nameEn'), { target: { value: 'Rebar' } })
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('initializes a duplicate with its preset and opens a fresh create form afterwards', async () => {
    await mount()
    fireEvent.click(screen.getByRole('button', { name: 'Duplicate as new' }))
    expect(document.getElementById('pf-nameEn')).toHaveValue('Rebar')
    expect(document.getElementById('pf-unitPrice')).toHaveValue('500')
    fireEvent.click(screen.getByRole('button', { name: /More details/ }))
    expect(document.getElementById('pf-sku')).toHaveValue('')
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'New product' }))
    expect(document.getElementById('pf-nameEn')).toHaveValue('')
    expect(document.getElementById('pf-categoryId')).toHaveValue('category-1')
  })

  it('saves the same product contract after editing', async () => {
    await mount()
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    fireEvent.change(document.getElementById('pf-nameEn'), { target: { value: 'Updated rebar' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(catalogService.updateProduct).toHaveBeenCalledExactlyOnceWith('product-1', {
      categoryId: 'category-1', nameAr: 'حديد تسليح', nameEn: 'Updated rebar', sku: 'RB-1', unit: 'ton',
      pricingMode: 1, unitPrice: 500, minimumOrderQuantity: 2, availableQuantity: 20,
      deliveryLeadTimeDays: 7, specifications: undefined, descriptionAr: undefined, descriptionEn: 'Original description', imageUrlsJson: null,
    }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })
})

describe('archive product', () => {
  it('archives the selected product through the catalog service after confirmation', async () => {
    catalogService.deleteProduct.mockResolvedValue('')
    await mount()
    fireEvent.click(screen.getByRole('button', { name: 'Archive' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm' }))
    await waitFor(() => expect(catalogService.deleteProduct).toHaveBeenCalledExactlyOnceWith('product-1'))
  })
})

describe('catalog service contract', () => {
  it('exposes every catalog method the page calls', async () => {
    const real = await vi.importActual('../../shared/api/services/catalogService')
    for (const name of ['getCategories', 'getUnits', 'getMyProducts', 'createProduct', 'updateProduct', 'deleteProduct']) {
      expect(typeof real.catalogService[name], name).toBe('function')
    }
  })
})

const textiles = {
  sectorId: 'category-1', sectorCode: 'TEXTILES', isOpen: true,
  fields: [
    { key: 'fabricType', type: 'select', required: true, labelEn: 'Fabric type', labelAr: 'نوع القماش',
      options: [{ value: 'woven', labelEn: 'Woven', labelAr: 'منسوج' }, { value: 'knitted', labelEn: 'Knitted', labelAr: 'تريكو' }] },
    { key: 'gsm', type: 'number', required: false, labelEn: 'Weight (GSM)', labelAr: 'الوزن (جم/م٢)' },
    { key: 'quantityUnit', type: 'unit', required: true, labelEn: 'Quantity unit', labelAr: 'وحدة الكمية', options: [{ value: 'meter', labelEn: 'Metre', labelAr: 'متر' }] },
  ],
}

describe.each([
  ['en', 'Fabric type', 'Woven', 'New product', 'Product code', 'Publish product'],
  ['ar', 'نوع القماش', 'منسوج', 'منتج جديد', 'كود المنتج', 'نشر المنتج'],
])('product sector template (%s)', (language, fabricLabel, woven, newLabel, skuLabel, publishLabel) => {
  beforeEach(() => {
    locale.language = language
    catalogService.getSectorTemplates.mockResolvedValue([textiles])
  })

  const openNew = async () => {
    await mount()
    fireEvent.click(screen.getByRole('button', { name: newLabel }))
    await screen.findByTestId('product-spec-fields')
  }

  it('shows the template fields for a new product, not the free-text specifications, and no unit field', async () => {
    await openNew()
    const specs = screen.getByTestId('product-spec-fields')
    expect(within(specs).getByText(new RegExp(fabricLabel))).toBeInTheDocument()
    expect(within(specs).getByRole('button', { name: woven })).toBeInTheDocument()
    expect(within(specs).queryByText(/Quantity unit|وحدة الكمية/)).not.toBeInTheDocument()
    expect(document.getElementById('pf-specifications')).not.toBeInTheDocument()
  })

  it('keeps the product code and the English description under the extras, labelled as optional', async () => {
    await openNew()
    expect(document.getElementById('pf-sku')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: language === 'en' ? /More details/ : /تفاصيل إضافية/ }))
    const extras = screen.getByTestId('product-extras')
    expect(within(extras).getByText(new RegExp(skuLabel))).toBeInTheDocument()
    expect(within(extras).getByText(new RegExp(skuLabel)).textContent).toMatch(language === 'en' ? /optional/ : /اختياري/)
    expect(document.getElementById('pf-descriptionEn')).toBeInTheDocument()
  })

  it("requires the template's required fields and sends the chosen values", async () => {
    await openNew()
    fireEvent.change(document.getElementById('pf-nameAr'), { target: { value: 'قماش قطن' } })
    fireEvent.change(document.getElementById('pf-unit'), { target: { value: 'ton' } })
    fireEvent.change(document.getElementById('pf-unitPrice'), { target: { value: '50' } })
    fireEvent.change(document.getElementById('pf-moq'), { target: { value: '5' } })
    fireEvent.change(document.getElementById('pf-leadTime'), { target: { value: '7' } })
    fireEvent.click(screen.getByRole('button', { name: publishLabel }))
    expect(await screen.findAllByRole('alert')).not.toHaveLength(0)
    expect(catalogService.createProduct).not.toHaveBeenCalled()

    const specs = screen.getByTestId('product-spec-fields')
    fireEvent.click(within(specs).getByRole('button', { name: woven }))
    fireEvent.change(within(specs).getByRole('spinbutton'), { target: { value: '150' } })
    fireEvent.click(screen.getByRole('button', { name: publishLabel }))
    await waitFor(() => expect(catalogService.createProduct).toHaveBeenCalled())
    const payload = catalogService.createProduct.mock.calls[0][0]
    expect(payload.specValues).toEqual({ fabricType: 'woven', gsm: '150' })
    expect(payload.specifications).toBeUndefined()
  })

  it('lets an older product keep its text specifications and saves without template values', async () => {
    catalogService.getMyProducts.mockResolvedValue({ items: [{ ...product, specifications: 'old text spec' }], totalCount: 1 })
    await mount()
    fireEvent.click(screen.getByRole('button', { name: language === 'ar' ? 'تعديل' : 'Edit' }))
    await screen.findByTestId('product-spec-fields')
    expect(document.getElementById('pf-specifications')).toHaveValue('old text spec')
    fireEvent.click(screen.getByRole('button', { name: language === 'ar' ? 'حفظ التعديلات' : 'Save changes' }))
    await waitFor(() => expect(catalogService.updateProduct).toHaveBeenCalled())
    const payload = catalogService.updateProduct.mock.calls[0][1]
    expect(payload.specifications).toBe('old text spec')
    expect(payload).not.toHaveProperty('specValues')
  })
})
