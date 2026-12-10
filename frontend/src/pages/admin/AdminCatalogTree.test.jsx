import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { adminService } from '../../shared/api/services/adminService'
import { catalogService } from '../../shared/api/services/catalogService'
import { useUIStore } from '../../store/uiStore'
import { translations } from '../../hooks/useTranslation'
import AdminCatalogTree from './AdminCatalogTree'

const toast = { success: vi.fn(), error: vi.fn() }
vi.mock('../../hooks/useToast', () => ({ useToast: () => toast }))
vi.mock('../../shared/api/services/adminService', () => ({
  adminService: { getSectors: vi.fn(), getSpecTemplates: vi.fn(), setSectorOpen: vi.fn(), getClosedSectorDemand: vi.fn(), getSectorOpenPreview: vi.fn(), getWaitingCompaniesCsv: vi.fn() },
}))
vi.mock('../../shared/api/services/catalogService', () => ({
  catalogService: { getAdminCategories: vi.fn(), createCategory: vi.fn(), renameCategory: vi.fn(), archiveCategory: vi.fn(), unarchiveCategory: vi.fn(), deleteCategory: vi.fn() },
}))

const rows = [
  { id: 't', code: 'TEXTILES', nameAr: 'منسوجات', nameEn: 'Textiles', isOpen: true, isArchived: false, rfqCount: 4, distinctBuyers: 3, activeProducts: 7 },
  { id: 'm', code: 'METALS', nameAr: 'معادن', nameEn: 'Metals', isOpen: false, isArchived: false, rfqCount: 2, distinctBuyers: 2, activeProducts: 0, waiting: { buyers: 5, buyersConsented: 3, suppliers: 2, suppliersConsented: 1 },
    demand: { waitingRfqs: 4, waitingRfqBuyers: 3, roughValue: 120000, rfqsWithoutBudget: 1, waitingProducts: 6, waitingProductSuppliers: 2 },
    lastChange: { isOpen: false, byEmail: 'admin@dealzone.test', atUtc: '2026-12-01T10:00:00Z' } },
  { id: 'o', code: 'OLD', nameAr: 'قديم', nameEn: 'Old sector', isOpen: false, isArchived: true, rfqCount: 0, distinctBuyers: 0, activeProducts: 0 },
]
const sub = (id, en, ar, extra = {}) => ({ id, code: en.toUpperCase(), nameEn: en, nameAr: ar, isArchived: false, subCategories: [], ...extra })
const tree = [
  { id: 't', code: 'TEXTILES', nameEn: 'Textiles', nameAr: 'منسوجات', isArchived: false, subCategories: [
    sub('c1', 'Cotton', 'قطن', { subCategories: [sub('c2', 'Combed', 'مسرّح')] }),
    sub('c3', 'Linen', 'كتان', { isArchived: true }),
  ] },
  { id: 'm', code: 'METALS', nameEn: 'Metals', nameAr: 'معادن', isArchived: false, subCategories: [] },
  { id: 'o', code: 'OLD', nameEn: 'Old sector', nameAr: 'قديم', isArchived: true, subCategories: [] },
]
const templates = [{ sectorId: 't', sectorCode: 'TEXTILES', isOpen: true, fields: [
  { key: 'gsm', type: 'number', required: true, labelEn: 'GSM', labelAr: 'الوزن (جم/م²)' },
] }]

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><AdminCatalogTree /></QueryClientProvider>)
}

describe.each([
  ['en', { metals: 'Metals', textiles: 'Textiles', cotton: 'Cotton', linen: 'Linen', openLabel: 'Open sector', confirm: 'Confirm', archive: 'Archive', showArchived: 'Show archived', addSector: 'Add sector', save: 'Save' }],
  ['ar', { metals: 'معادن', textiles: 'منسوجات', cotton: 'قطن', linen: 'كتان', openLabel: 'افتح القطاع', confirm: 'تأكيد', archive: 'أرشفة', showArchived: 'اعرض المؤرشف', addSector: 'إضافة قطاع', save: 'حفظ' }],
])('AdminCatalogTree (%s)', (lang, w) => {
  beforeEach(() => {
    vi.clearAllMocks()
    useUIStore.setState({ language: lang })
    adminService.getSectors.mockResolvedValue(rows)
    adminService.getSpecTemplates.mockResolvedValue(templates)
    adminService.getClosedSectorDemand.mockResolvedValue({ items: [], pageNumber: 1, pageSize: 20, totalCount: 0, totalPages: 0 })
    adminService.setSectorOpen.mockResolvedValue({ ...rows[1], isOpen: true })
    adminService.getSectorOpenPreview.mockResolvedValue({ companiesToNotify: 4, buyersToNotify: 3, suppliersToNotify: 1, waitingRfqs: 4, waitingProducts: 6 })
    catalogService.getAdminCategories.mockResolvedValue(tree)
    catalogService.archiveCategory.mockResolvedValue({})
    catalogService.unarchiveCategory.mockResolvedValue({})
    catalogService.createCategory.mockResolvedValue({})
    catalogService.renameCategory.mockResolvedValue({})
    catalogService.deleteCategory.mockRejectedValue(Object.assign(new Error('blocked'), { code: 'category.inUse' }))
  })

  const expand = async (code, name) => {
    await userEvent.click(await screen.findByRole('button', { name: new RegExp(`^${lang === 'en' ? 'Show details of' : 'اعرض تفاصيل'} ${name}`) }))
    return screen.getByTestId(`sector-details-${code}`)
  }

  it('renders the sectors as rows and their categories (any depth) under them once expanded; archived stay hidden', async () => {
    mount()
    expect(await screen.findByTestId('sector-TEXTILES')).toBeInTheDocument()
    expect(screen.getByTestId('sector-METALS')).toBeInTheDocument()
    expect(screen.queryByTestId('sector-OLD')).toBeNull()
    expect(screen.queryByText(w.cotton)).toBeNull() // collapsed
    const details = await expand('TEXTILES', w.textiles)
    expect(within(details).getByText(w.cotton)).toBeInTheDocument()
    expect(within(details).getByText(lang === 'en' ? 'Combed' : 'مسرّح')).toBeInTheDocument()
    expect(within(details).queryByText(w.linen)).toBeNull()
  })

  it('shows the spec template read-only, and the waiting demand of a closed sector', async () => {
    mount()
    const details = await expand('TEXTILES', w.textiles)
    expect(within(details).getByTestId('template-TEXTILES')).toHaveTextContent(lang === 'en' ? 'GSM' : 'الوزن')
    expect(within(details).getByTestId('template-TEXTILES').querySelector('input,button')).toBeNull()
    expect(screen.getByTestId('waiting-rfqs-METALS')).toHaveTextContent(/4/)
    expect(screen.getByTestId('waiting-rfqs-METALS')).toHaveTextContent(/120/)
    expect(screen.getByTestId('waiting-products-METALS')).toHaveTextContent('6')
    expect(screen.getByTestId('waiting-buyers-METALS')).toHaveTextContent(/5.*3/)
    expect(screen.queryByTestId('waiting-buyers-TEXTILES')).toBeNull()
  })

  it('the open toggle asks for confirmation with the notify count, then calls the API', async () => {
    mount()
    await screen.findByTestId('sector-METALS')
    await userEvent.click(screen.getByRole('button', { name: w.openLabel }))
    expect(adminService.setSectorOpen).not.toHaveBeenCalled()
    const text = await screen.findByTestId('open-preview')
    await waitFor(() => expect(text).toHaveTextContent(lang === 'en' ? /4 companies will be notified \(3 buyers, 1 suppliers\)/ : /هيتبعت إشعار لـ ٤|هيتبعت إشعار لـ 4/))
    await userEvent.click(screen.getByRole('button', { name: w.confirm }))
    await waitFor(() => expect(adminService.setSectorOpen).toHaveBeenCalledWith('m', true))
  })

  it('offers a CSV export for a closed sector only', async () => {
    adminService.getWaitingCompaniesCsv.mockResolvedValue(new Blob(['x']))
    URL.createObjectURL = vi.fn(() => 'blob:x')
    URL.revokeObjectURL = vi.fn()
    mount()
    await screen.findByTestId('sector-METALS')
    expect(screen.queryByTestId('export-csv-TEXTILES')).toBeNull()
    await userEvent.click(screen.getByTestId('export-csv-METALS'))
    await waitFor(() => expect(adminService.getWaitingCompaniesCsv).toHaveBeenCalledWith('m'))
  })

  it('archive flow: confirm dialog first, then the API; an open sector cannot be archived from the row', async () => {
    mount()
    const textilesDetails = await expand('TEXTILES', w.textiles)
    // the open sector's own archive button is disabled
    expect(within(textilesDetails).getByRole('button', { name: new RegExp(`^${w.archive} · ${w.textiles}`) })).toBeDisabled()
    await userEvent.click(within(textilesDetails).getByRole('button', { name: new RegExp(`^${w.archive} · ${w.cotton}`) }))
    expect(catalogService.archiveCategory).not.toHaveBeenCalled()
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: w.archive }))
    await waitFor(() => expect(catalogService.archiveCategory).toHaveBeenCalledWith('c1'))
  })

  it('show archived reveals archived sectors and categories, which can be restored', async () => {
    mount()
    await screen.findByTestId('sector-TEXTILES')
    await userEvent.click(screen.getByLabelText(w.showArchived))
    expect(await screen.findByTestId('sector-OLD')).toBeInTheDocument()
    const details = await expand('TEXTILES', w.textiles)
    expect(within(details).getByText(w.linen)).toBeInTheDocument()
    await userEvent.click(within(details).getByRole('button', { name: new RegExp(`${lang === 'en' ? 'Restore' : 'استرجاع'} · ${w.linen}`) }))
    await waitFor(() => expect(catalogService.unarchiveCategory).toHaveBeenCalledWith('c3'))
  })

  it('adds a sector (no parent) and a category under a sector; rename sends both names', async () => {
    mount()
    await screen.findByTestId('sector-TEXTILES')
    await userEvent.click(screen.getByRole('button', { name: w.addSector }))
    let dialog = await screen.findByRole('dialog')
    const [en, ar] = within(dialog).getAllByRole('textbox')
    await userEvent.type(en, 'Paper')
    await userEvent.type(ar, 'ورق')
    await userEvent.click(within(dialog).getByRole('button', { name: w.save }))
    await waitFor(() => expect(catalogService.createCategory).toHaveBeenCalledWith({ nameEn: 'Paper', nameAr: 'ورق', code: null, parentCategoryId: null }))

    const details = await expand('TEXTILES', w.textiles)
    await userEvent.click(within(details).getByRole('button', { name: new RegExp(`^${lang === 'en' ? 'Add category' : 'إضافة تصنيف'} · ${w.textiles}`) }))
    dialog = await screen.findByRole('dialog')
    const [en2, ar2] = within(dialog).getAllByRole('textbox')
    await userEvent.type(en2, 'Wool')
    await userEvent.type(ar2, 'صوف')
    await userEvent.click(within(dialog).getByRole('button', { name: w.save }))
    await waitFor(() => expect(catalogService.createCategory).toHaveBeenCalledWith({ nameEn: 'Wool', nameAr: 'صوف', code: null, parentCategoryId: 't' }))

    await userEvent.click(within(details).getByRole('button', { name: new RegExp(`^${lang === 'en' ? 'Rename' : 'تغيير الاسم'} · ${w.cotton}`) }))
    dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: w.save }))
    await waitFor(() => expect(catalogService.renameCategory).toHaveBeenCalledWith('c1', { nameAr: 'قطن', nameEn: 'Cotton' }))
  })

  it('a blocked delete shows the translated reason from the server', async () => {
    catalogService.deleteCategory.mockRejectedValue(new Error(translations[lang]['category.inUse']))
    mount()
    const details = await expand('TEXTILES', w.textiles)
    await userEvent.click(within(details).getByRole('button', { name: new RegExp(`^${lang === 'en' ? 'Delete' : 'مسح'} · ${w.cotton}`) }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: lang === 'en' ? 'Delete' : 'مسح' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(translations[lang]['category.inUse']))
  })
})

describe('tree translations', () => {
  it('every adminTree / category error key exists in both languages', () => {
    const keys = Object.keys(translations.en).filter((k) => k.startsWith('adminTree.') || ['category.inUse', 'category.hasChildren', 'category.parentArchived', 'sector.closeBeforeArchive', 'adminCatalog.tab.tree'].includes(k))
    expect(keys.length).toBeGreaterThan(30)
    for (const k of keys) expect(translations.ar[k], k).toBeTruthy()
  })
})
