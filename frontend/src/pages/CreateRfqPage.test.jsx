import { describe, it, expect, vi, beforeEach } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { rfqService } from '../shared/api/services/rfqService'
import { photoService } from '../shared/api/services/photoService'
import { catalogService } from '../shared/api/services/catalogService'
import { useUIStore } from '../store/uiStore'
import { useAuthStore } from '../store/authStore'
import { translations } from '../hooks/useTranslation'
import { DRAFT_KEY, daysKey, addDays, toDateInput } from '../components/rfq/wizard/rfqWizard'
import CreateRfqPage from './CreateRfqPage'

const permission = vi.hoisted(() => ({ canManageRfqs: true, isSupplierOnly: false }))
vi.mock('../hooks/usePermissions', () => ({ usePermissions: () => permission }))
const toastApi = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn() }))
vi.mock('../hooks/useToast', () => ({ useToast: () => toastApi }))
vi.mock('../shared/api/services/photoService', () => ({ photoService: { uploadRfq: vi.fn() } }))
vi.mock('../shared/api/services/rfqService', () => ({ rfqService: { create: vi.fn(), get: vi.fn() } }))
vi.mock('../shared/api/services/catalogService', () => ({
  catalogService: {
    getCategories: vi.fn(async () => [
      { id: 'tex', code: 'TEXTILES', nameEn: 'Textiles', nameAr: 'منسوجات', parentCategoryId: null, isOpen: true, subCategories: [{ id: 'cotton', parentCategoryId: 'tex', subCategories: [] }] },
      { id: 'met', code: 'METALS', nameEn: 'Metals', nameAr: 'معادن', parentCategoryId: null, isOpen: false, subCategories: [] },
      { id: 'foo', code: 'FOOD', nameEn: 'Food inputs', nameAr: 'مدخلات غذائية', parentCategoryId: null, isOpen: false, subCategories: [] },
    ]),
    getSectorTemplates: vi.fn(async () => [{
      sectorId: 'met', sectorCode: 'METALS', isOpen: false,
      wording: { itemNounAr: 'خامة', itemNounEn: 'material', icon: 'layers' },
      fields: [
        { key: 'form', type: 'select', required: true, labelEn: 'Form', labelAr: 'الشكل', options: [
          { value: 'rebar', labelEn: 'Rebar', labelAr: 'حديد تسليح' }, { value: 'sheet', labelEn: 'Sheet', labelAr: 'ألواح' }] },
        { key: 'grade', type: 'text', required: false, labelEn: 'Grade', labelAr: 'الدرجة' },
        { key: 'quantityUnit', type: 'unit', required: true, labelEn: 'Quantity unit', labelAr: 'وحدة الكمية', options: [
          { value: 'ton', labelEn: 'Ton', labelAr: 'طن' }, { value: 'kg', labelEn: 'Kilogram', labelAr: 'كيلوجرام' }] },
      ],
    }, {
      sectorId: 'tex', sectorCode: 'TEXTILES', isOpen: true,
      wording: { itemNounAr: 'قماش', itemNounEn: 'fabric', icon: 'shirt' },
      fields: [
        { key: 'fabricType', type: 'select', required: true, labelEn: 'Fabric type', labelAr: 'نوع القماش', options: [
          { value: 'woven', labelEn: 'Woven', labelAr: 'منسوج' }, { value: 'knitted', labelEn: 'Knitted', labelAr: 'تريكو' }] },
        { key: 'material', type: 'select', required: false, labelEn: 'Material', labelAr: 'الخامة', options: [
          { value: 'cotton', labelEn: 'Cotton', labelAr: 'قطن' }, { value: 'other', labelEn: 'Other', labelAr: 'أخرى' }] },
        { key: 'gsm', type: 'number', required: false, labelEn: 'Weight (GSM)', labelAr: 'الوزن (جم/م٢)' },
        { key: 'width', type: 'number', required: false, labelEn: 'Width (cm)', labelAr: 'العرض (سم)' },
        { key: 'colour', type: 'text', required: false, labelEn: 'Colour', labelAr: 'اللون' },
        { key: 'quantityUnit', type: 'unit', required: true, labelEn: 'Quantity unit', labelAr: 'وحدة الكمية', options: [
          { value: 'meter', labelEn: 'Metre', labelAr: 'متر' }, { value: 'kg', labelEn: 'Kilogram', labelAr: 'كيلوجرام' }] },
      ],
    }, {
      // a sector with no wording at all: the neutral texts are used
      sectorId: 'foo', sectorCode: 'FOOD', isOpen: false,
      fields: [{ key: 'product', type: 'text', required: true, labelEn: 'Product', labelAr: 'المنتج' }],
    }]),
    getUnits: vi.fn(async () => [{ id: 'u-m', code: 'm' }, { id: 'u-kg', code: 'kg' }]),
  },
}))
vi.mock('../shared/api/services/referenceService', () => ({
  referenceService: {
    getGovernorates: vi.fn(async () => [
      { code: 'cairo', nameAr: 'القاهرة', nameEn: 'Cairo', countryCode: 'EG', isActive: true, sortOrder: 10 },
      { code: 'giza', nameAr: 'الجيزة', nameEn: 'Giza', countryCode: 'EG', isActive: true, sortOrder: 20 },
    ]),
  },
}))

function mount(path = '/rfqs/new') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/rfqs/new" element={<CreateRfqPage />} />
          <Route path="/rfqs/:id" element={<p>RFQ detail</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe.each(['en', 'ar'])('RFQ wizard in %s', (lang) => {
  const tr = (k, params = {}) => Object.entries(params).reduce((s, [p, v]) => s.replace(`{${p}}`, v), translations[lang][k])
  const user = userEvent.setup()
  const btn = (name) => screen.getByRole('button', { name })
  const next = () => user.click(btn(tr('wiz.next')))
  const daysText = (n) => tr(daysKey(n, lang === 'ar'), { n })
  const stepLabel = (n) => expect(screen.getByTestId('wizard-step-label')).toHaveTextContent(tr('wiz.step', { current: n, total: 3 }))
  // a chip inside the field whose label is `field`
  const inField = (field) => within(screen.getByText(field).closest('div'))

  beforeEach(() => {
    cleanup()
    vi.clearAllMocks()
    localStorage.clear()
    useUIStore.setState({ language: lang })
    permission.canManageRfqs = true
    permission.isSupplierOnly = false
    rfqService.create.mockResolvedValue({ id: 'new-1' })
  })

  const pickTextiles = async () => {
    await user.click(await screen.findByRole('radio', { name: new RegExp(lang === 'ar' ? 'منسوجات' : 'Textiles') }))
  }

  it('shows the sector cards with the closed sector marked Coming soon, on step 1 of 3', async () => {
    mount()
    expect(await screen.findByRole('radio', { name: new RegExp(lang === 'ar' ? 'منسوجات' : 'Textiles') })).toBeInTheDocument()
    const metals = screen.getByRole('radio', { name: new RegExp(lang === 'ar' ? 'معادن' : 'Metals') })
    expect(metals).toHaveTextContent(tr('sector.comingSoon'))
    stepLabel(1)
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1')
    // photos appear once a sector is chosen: optional (0 of 5); there are no address / price / budget fields anywhere
    expect(screen.queryByTestId('photo-count')).toBeNull()
    await pickTextiles()
    expect(screen.getByTestId('photo-count')).toHaveTextContent(tr('photo.count', { count: 0, max: 5 }))
    expect(screen.queryByLabelText(/address|العنوان/i)).toBeNull()
  })

  it('needs only the sector and the fabric type on step 1, with an inline plain message', async () => {
    mount()
    await pickTextiles()
    await next()
    expect(await screen.findByText(tr('wiz.err.field').replace('{field}', lang === 'ar' ? 'نوع القماش' : 'Fabric type'))).toBeInTheDocument()
    stepLabel(1)
    await user.click(screen.getByRole('button', { name: lang === 'ar' ? 'منسوج' : 'Woven' }))
    await next()
    stepLabel(2)
    expect(screen.queryByLabelText(/address|العنوان/i)).toBeNull()
  })

  it('every list has Other with a text box, and GSM/width/colour have Not sure and presets that only fill the number', async () => {
    mount()
    await pickTextiles()
    // Other on the material list opens a text input
    const material = inField(lang === 'ar' ? 'الخامة' : 'Material')
    await user.click(material.getAllByRole('button', { name: tr('wiz.other') })[0])
    const other = await screen.findByLabelText(new RegExp(`${tr('wiz.other')}$`))
    await user.type(other, 'Linen')
    expect(other).toHaveValue('Linen')
    // fabric type has its own Other too
    expect(inField(lang === 'ar' ? 'نوع القماش' : 'Fabric type').getByRole('button', { name: tr('wiz.other') })).toBeInTheDocument()
    // GSM: preset fills 180 and stays editable
    const gsmLabel = lang === 'ar' ? 'الوزن (جم/م٢)' : 'Weight (GSM)'
    await user.click(screen.getByRole('button', { name: new RegExp(tr('wiz.gsm.medium')) }))
    const gsm = screen.getByLabelText(gsmLabel)
    expect(gsm).toHaveValue(180)
    await user.clear(gsm)
    await user.type(gsm, '215')
    expect(gsm).toHaveValue(215)
    // Not sure disables the box and explains
    await user.click(inField(gsmLabel).getAllByRole('button', { name: tr('wiz.notSure') })[0])
    expect(screen.getByLabelText(gsmLabel)).toBeDisabled()
    expect(screen.getAllByText(tr('wiz.notSureHint')).length).toBeGreaterThan(0)
    // width preset
    await user.click(screen.getByRole('button', { name: '160' }))
    expect(screen.getByLabelText(lang === 'ar' ? 'العرض (سم)' : 'Width (cm)')).toHaveValue(160)
    // colour: free text works next to the swatches
    await user.click(screen.getByRole('button', { name: tr('wiz.colour.navy') }))
    expect(screen.getByLabelText(lang === 'ar' ? 'اللون' : 'Colour')).toHaveValue(tr('wiz.colour.navy'))
  })

  it('a closed sector uses its own template and is sent as a normal request (stored as waiting demand by the backend)', async () => {
    mount()
    await user.click(await screen.findByRole('radio', { name: new RegExp(lang === 'ar' ? 'معادن' : 'Metals') }))
    expect(screen.getByText(tr('sector.closed.title'))).toBeInTheDocument()
    expect(screen.getByText(tr('wiz.sector.closedHint'))).toBeInTheDocument()
    // the metals template fields, not the free description box
    expect(screen.getByText(lang === 'ar' ? 'الشكل' : 'Form')).toBeInTheDocument()
    expect(screen.queryByLabelText(tr('wiz.closed.describe'))).toBeNull()
    await user.click(screen.getByRole('button', { name: lang === 'ar' ? 'حديد تسليح' : 'Rebar' }))
    await next()
    stepLabel(2)
    await user.type(screen.getByLabelText(tr('wiz.qty')), '20')
    await user.click(screen.getByRole('button', { name: lang === 'ar' ? 'طن' : 'Ton' }))
    await user.selectOptions(screen.getByLabelText(tr('wiz.governorate')), 'Cairo')
    await next()
    await user.click(btn(tr('wiz.send')))
    await waitFor(() => expect(rfqService.create).toHaveBeenCalledTimes(1))
    const p = rfqService.create.mock.calls[0][0]
    expect(p.targetCategoryId).toBe('met')
    expect(p.items[0].specValues).toMatchObject({ form: 'rebar', quantityUnit: 'ton' })
  })

  it('a closed sector with no template at all still falls back to a free description', async () => {
    const all = await catalogService.getSectorTemplates()
    catalogService.getSectorTemplates.mockResolvedValueOnce(all.filter((t) => t.sectorCode === 'TEXTILES'))
    mount()
    await user.click(await screen.findByRole('radio', { name: new RegExp(lang === 'ar' ? 'معادن' : 'Metals') }))
    expect(screen.getByLabelText(tr('wiz.closed.describe'))).toBeInTheDocument()
    await user.type(screen.getByLabelText(tr('wiz.closed.describe')), 'Rebar 12mm')
    await next()
    stepLabel(2)
  })

  it('walks all 3 steps and sends the right payload: derived name, no address, no price, publish', async () => {
    mount()
    await pickTextiles()
    await user.click(screen.getByRole('button', { name: lang === 'ar' ? 'منسوج' : 'Woven' }))
    await user.click(screen.getByRole('button', { name: new RegExp(tr('wiz.gsm.medium')) }))
    await user.click(inField(lang === 'ar' ? 'اللون' : 'Colour').getAllByRole('button', { name: tr('wiz.notSure') })[0])
    await next()

    // step 2: quantity + unit in one control, governorate, deadline chips (default 7)
    await user.type(screen.getByLabelText(tr('wiz.qty')), '500')
    await user.click(screen.getByRole('button', { name: lang === 'ar' ? 'كيلوجرام' : 'Kilogram' }))
    await user.selectOptions(screen.getByLabelText(tr('wiz.governorate')), 'Cairo')
    expect(screen.getByRole('button', { name: daysText(7) })).toHaveAttribute('aria-pressed', 'true')
    await user.click(screen.getByRole('button', { name: daysText(14) }))
    await next()

    // step 3: summary as the supplier sees it and an auto title
    stepLabel(3)
    expect(screen.getByTestId('spec-values')).toHaveTextContent(tr('wiz.notSure'))
    const title = screen.getByLabelText(tr('wiz.review.title'))
    expect(title.value).toContain('180')
    await user.click(btn(tr('wiz.send')))

    await waitFor(() => expect(rfqService.create).toHaveBeenCalledTimes(1))
    const p = rfqService.create.mock.calls[0][0]
    expect(p).toMatchObject({
      publishImmediately: true, deliveryGovernorate: 'Cairo', deliveryCity: 'Cairo', currency: 'EGP', targetCategoryId: 'tex',
    })
    expect(p).not.toHaveProperty('deliveryAddress')
    expect(p).not.toHaveProperty('targetBudget')
    expect(p.items).toHaveLength(1)
    expect(p.items[0]).toMatchObject({
      categoryId: 'tex', quantity: 500, unitOfMeasureId: 'u-kg',
      specValues: { fabricType: 'woven', gsm: '180', colour: 'unsure', quantityUnit: 'kg' },
    })
    expect(p.items[0].materialName).toBe(lang === 'ar' ? 'منسوج' : 'Woven')
    expect(p.items[0]).not.toHaveProperty('targetPricePerUnit')
    const days = (new Date(p.closingDateUtc) - Date.now()) / 86400000
    expect(days).toBeGreaterThan(13.9)
    expect(days).toBeLessThan(14.1)
    await screen.findByText('RFQ detail')
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull()
  })

  const sendWithPhotos = async (files) => {
    mount()
    await pickTextiles()
    await user.click(screen.getByRole('button', { name: lang === 'ar' ? 'منسوج' : 'Woven' }))
    if (files.length) {
      fireEvent.change(screen.getByTestId('photo-input'), { target: { files } })
      await waitFor(() => expect(screen.getAllByTestId('photo-thumb')).toHaveLength(files.length))
    }
    await next()
    await user.type(screen.getByLabelText(tr('wiz.qty')), '200')
    await user.click(screen.getByRole('button', { name: lang === 'ar' ? 'متر' : 'Metre' }))
    await user.selectOptions(screen.getByLabelText(tr('wiz.governorate')), 'Cairo')
    await next()
    await user.click(btn(tr('wiz.send')))
    await waitFor(() => expect(rfqService.create).toHaveBeenCalledTimes(1))
  }
  const photo = (name) => new File([new Uint8Array(50)], name, { type: 'image/jpeg' })

  it('sends fine with zero photos and uploads none', async () => {
    await sendWithPhotos([])
    await screen.findByText('RFQ detail')
    expect(photoService.uploadRfq).not.toHaveBeenCalled()
  })

  it('uploads the chosen photos to the new RFQ after it is created', async () => {
    photoService.uploadRfq.mockResolvedValue({ id: 'p1' })
    await sendWithPhotos([photo('a.jpg'), photo('b.jpg')])
    await screen.findByText('RFQ detail')
    expect(photoService.uploadRfq).toHaveBeenCalledTimes(2)
    expect(photoService.uploadRfq.mock.calls[0][0]).toBe('new-1')
    expect(photoService.uploadRfq.mock.calls[0][1].name).toBe('a.jpg')
    expect(toastApi.warning).not.toHaveBeenCalled()
  })

  it('a failed photo never undoes the saved RFQ: it still opens, with a translated warning', async () => {
    photoService.uploadRfq.mockRejectedValue(new Error('boom'))
    await sendWithPhotos([photo('a.jpg')])
    await screen.findByText('RFQ detail')
    expect(toastApi.warning).toHaveBeenCalledWith(tr('photo.someFailed', { count: 1 }))
  })

  it('the second fabric is one tap away and gets its own quantity', async () => {
    mount()
    await pickTextiles()
    await user.click(screen.getByRole('button', { name: lang === 'ar' ? 'منسوج' : 'Woven' }))
    await user.click(btn(tr('wiz.addItem', { noun: lang === 'ar' ? 'قماش' : 'fabric' })))
    expect(screen.getByText(tr('wiz.item', { n: 2, noun: lang === 'ar' ? 'قماش' : 'Fabric' }))).toBeInTheDocument()
    await user.click(screen.getAllByRole('button', { name: lang === 'ar' ? 'تريكو' : 'Knitted' }).at(-1))
    await next()
    // one quantity per fabric (+ the free number of days for the deadline)
    expect(screen.getAllByRole('spinbutton')).toHaveLength(3)
  })

  it('disables Send and says why when something is missing', async () => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({
      savedAt: Date.now(),
      state: {
        step: 2, sectorId: 'tex', description: '', notes: '', governorate: '', city: '', closingDays: 7, neededBy: '', title: '', titleEdited: false,
        targetSupplierId: '', targetSupplierName: '',
        items: [{ id: 'a', values: { fabricType: 'woven' }, otherOn: {}, quantity: '', productName: '', materialId: '', categoryId: '' }],
      },
    }))
    mount()
    await user.click(await screen.findByRole('button', { name: tr('wiz.draft.restore') }))
    expect(btn(tr('wiz.send'))).toBeDisabled()
    expect(screen.getByTestId('send-blocked')).toHaveTextContent(tr('wiz.err.qty'))
  })

  it('offers to restore an unfinished draft and auto-saves new input', async () => {
    mount()
    await pickTextiles()
    await waitFor(() => expect(JSON.parse(localStorage.getItem(DRAFT_KEY)).state.sectorId).toBe('tex'), { timeout: 2000 })
    cleanup()
    mount()
    expect(await screen.findByTestId('draft-banner')).toHaveTextContent(tr('wiz.draft.found'))
    await user.click(btn(tr('wiz.draft.restore')))
    expect(screen.getByRole('radio', { name: new RegExp(lang === 'ar' ? 'منسوجات' : 'Textiles') })).toHaveAttribute('aria-checked', 'true')
    expect(screen.queryByTestId('draft-banner')).toBeNull()
  })

  it('Start over discards the draft', async () => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ savedAt: Date.now(), state: { sectorId: 'tex', step: 0, items: [{ id: 'a', values: {}, otherOn: {}, quantity: '' }], closingDays: 7 } }))
    mount()
    await user.click(await screen.findByRole('button', { name: tr('wiz.draft.discard') }))
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull()
    expect(screen.getByRole('radio', { name: new RegExp(lang === 'ar' ? 'منسوجات' : 'Textiles') })).toHaveAttribute('aria-checked', 'false')
  })

  it('Repeat opens the wizard pre-filled from the earlier RFQ', async () => {
    rfqService.get.mockResolvedValue({
      id: 'old', deliveryGovernorate: 'Giza', deliveryCity: 'Giza', notes: 'Call before delivery',
      items: [{ categoryId: 'cotton', quantity: 300, materialName: 'Woven', specValues: { fabricType: 'woven', gsm: '200', quantityUnit: 'kg' } }],
    })
    mount('/rfqs/new?repeat=old')
    expect(await screen.findByText(tr('wiz.repeat.banner'))).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: new RegExp(lang === 'ar' ? 'منسوجات' : 'Textiles') })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByLabelText(lang === 'ar' ? 'الوزن (جم/م٢)' : 'Weight (GSM)')).toHaveValue(200)
    expect(screen.getByLabelText(tr('wiz.notes'))).toHaveValue('Call before delivery')
    await next()
    expect(screen.getByLabelText(tr('wiz.qty'))).toHaveValue(300)
    expect(screen.getByLabelText(tr('wiz.governorate'))).toHaveValue('Giza')
  })

  /* --------------------- durations: chips + free number / date --------------------- */

  const goToStep2 = async () => {
    mount()
    await pickTextiles()
    await user.click(screen.getByRole('button', { name: lang === 'ar' ? 'منسوج' : 'Woven' }))
    await next()
    await user.type(screen.getByLabelText(tr('wiz.qty')), '100')
    await user.selectOptions(screen.getByLabelText(tr('wiz.governorate')), 'Cairo')
  }
  const sendFromStep2 = async () => {
    await next()
    await user.click(btn(tr('wiz.send')))
  }

  it('quotes deadline: any number of days can be typed, and the chips follow it', async () => {
    await goToStep2()
    const input = screen.getByLabelText(tr('wiz.daysInput'))
    expect(input).toHaveValue(7)
    await user.clear(input)
    await user.type(input, '10')
    // no chip matches 10, and the closing date text is shown for it
    ;[3, 7, 14].forEach((n) => expect(screen.getByRole('button', { name: daysText(n) })).toHaveAttribute('aria-pressed', 'false'))
    expect(screen.getByTestId('deadline-date')).toBeInTheDocument()
    await sendFromStep2()
    await waitFor(() => expect(rfqService.create).toHaveBeenCalledTimes(1))
    const sent = (new Date(rfqService.create.mock.calls[0][0].closingDateUtc) - Date.now()) / 86400000
    expect(sent).toBeGreaterThan(9.9)
    expect(sent).toBeLessThan(10.1)
    // a chip fills the same box
    cleanup()
  })

  it('a chip fills the days box, and an empty or zero value blocks Next with a message next to the box', async () => {
    await goToStep2()
    const input = screen.getByLabelText(tr('wiz.daysInput'))
    await user.click(screen.getByRole('button', { name: daysText(3) }))
    expect(input).toHaveValue(3)
    await user.clear(input)
    await next()
    stepLabel(2)
    expect(await screen.findByText(tr('wiz.err.days', { min: 1, max: 365 }))).toBeInTheDocument()
    expect(input).toHaveAttribute('aria-invalid', 'true')
    await user.type(input, '0')
    await next()
    stepLabel(2)
    await user.clear(input)
    await user.type(input, '21')
    await next()
    stepLabel(3)
  })

  it('needed-by: quick chips set the date, "flexible" clears it, and a date can be typed', async () => {
    await goToStep2()
    const dateBox = screen.getByLabelText(tr('wiz.neededBy'))
    expect(screen.getByRole('button', { name: tr('wiz.neededByNone') })).toHaveAttribute('aria-pressed', 'true')
    await user.click(screen.getByRole('button', { name: tr('wiz.neededBy.in30') }))
    expect(dateBox).toHaveValue(toDateInput(addDays(30)))
    await user.click(screen.getByRole('button', { name: tr('wiz.neededByNone') }))
    expect(dateBox).toHaveValue('')
    fireEvent.change(dateBox, { target: { value: toDateInput(addDays(45)) } })
    expect(dateBox).toHaveValue(toDateInput(addDays(45)))
    // a chip that would fall before the quotes deadline is not offered
    await user.clear(screen.getByLabelText(tr('wiz.daysInput')))
    await user.type(screen.getByLabelText(tr('wiz.daysInput')), '20')
    expect(screen.getByRole('button', { name: tr('wiz.neededBy.in14') })).toBeDisabled()
    await sendFromStep2()
    await waitFor(() => expect(rfqService.create).toHaveBeenCalledTimes(1))
    const p = rfqService.create.mock.calls[0][0]
    expect(new Date(p.requiredDeliveryDateUtc) >= new Date(p.closingDateUtc)).toBe(true)
  })

  it('the live summary on step 2 shows what is being requested and updates with the quantity', async () => {
    await goToStep2()
    expect(screen.getByTestId('live-summary')).toHaveTextContent('100')
    await user.click(within(screen.getByTestId('live-summary')).getByRole('button', { name: tr('wiz.edit') }))
    stepLabel(1)
  })

  /* ------------------------------ failed sends ------------------------------- */

  const apiError = (status, body = {}) => Object.assign(new Error('Raw English text from the server'), {
    status, problem: { status, ...body }, validationErrors: body.errors || null, errorCodes: body.errorCodes || null, code: body.code || null,
  })
  const sendOnReview = async () => {
    await goToStep2()
    await next()
    stepLabel(3)
    await user.click(btn(tr('wiz.send')))
  }

  it('shows the translated server reason above Send and next to the field, never a silent failure or an English toast', async () => {
    rfqService.create.mockRejectedValue(apiError(400, {
      errors: { DeliveryGovernorate: ['Choose a governorate from the list.'], 'Items[0].Quantity': ['Quantity must be greater than zero.'] },
      errorCodes: { DeliveryGovernorate: ['governorate.invalid'] },
    }))
    await sendOnReview()
    const failed = await screen.findByTestId('send-failed')
    expect(failed).toHaveTextContent(tr('wiz.srv.fields', { reason: tr('governorate.invalid') }))
    expect(failed).not.toHaveTextContent('Raw English')
    expect(toastApi.error).not.toHaveBeenCalled()
    // "Go fix it" takes the buyer to the step whose fields are named, with the messages next to them
    await user.click(within(failed).getByRole('button', { name: tr('wiz.fixIt') }))
    stepLabel(2)
    expect(await screen.findByText(tr('governorate.invalid'))).toBeInTheDocument()
    expect(screen.getByText(tr('wiz.err.qty'))).toBeInTheDocument()
    expect(screen.getByLabelText(tr('wiz.governorate'))).toHaveAttribute('aria-invalid', 'true')
    // editing the field clears the stale message
    await user.selectOptions(screen.getByLabelText(tr('wiz.governorate')), 'Giza')
    expect(screen.queryByTestId('send-failed')).toBeNull()
  })

  it('a spec value refused by the server is shown on its field in step 1', async () => {
    rfqService.create.mockRejectedValue(apiError(400, {
      errors: { 'SpecValues.gsm': ["'GSM' must be a positive number."] }, errorCodes: { 'SpecValues.gsm': ['rfq.spec.invalid'] },
    }))
    await sendOnReview()
    await user.click(within(await screen.findByTestId('send-failed')).getByRole('button', { name: tr('wiz.fixIt') }))
    stepLabel(1)
    expect(await screen.findByText(tr('rfq.spec.invalid'))).toBeInTheDocument()
  })

  it('a network failure says so in plain words, keeps the form, and the same button retries', async () => {
    rfqService.create.mockRejectedValueOnce(apiError(0)).mockResolvedValueOnce({ id: 'new-1' })
    await sendOnReview()
    expect(await screen.findByTestId('send-failed')).toHaveTextContent(tr('wiz.srv.network'))
    await waitFor(() => expect(localStorage.getItem(DRAFT_KEY)).not.toBeNull(), { timeout: 2000 })
    await user.click(btn(tr('wiz.retry')))
    await screen.findByText('RFQ detail')
    expect(rfqService.create).toHaveBeenCalledTimes(2)
  })

  it('a server error (5xx) asks to try again later without losing the request', async () => {
    rfqService.create.mockRejectedValue(apiError(500, { title: 'boom' }))
    await sendOnReview()
    expect(await screen.findByTestId('send-failed')).toHaveTextContent(tr('wiz.srv.server'))
    expect(btn(tr('wiz.retry'))).toBeEnabled()
  })

  it('Next that is refused scrolls to the first message instead of failing silently', async () => {
    const spy = vi.fn()
    Element.prototype.scrollIntoView = spy
    mount()
    await pickTextiles()
    spy.mockClear()
    await next()
    expect(await screen.findByText(tr('wiz.err.field').replace('{field}', lang === 'ar' ? 'نوع القماش' : 'Fabric type'))).toBeInTheDocument()
    await waitFor(() => expect(spy).toHaveBeenCalled())
  })

  /* ----------------------- wording and layout by sector ---------------------- */

  it('the item wording comes from the sector template: fabric for textiles, material for metals', async () => {
    mount()
    await user.click(await screen.findByRole('radio', { name: new RegExp(lang === 'ar' ? 'معادن' : 'Metals') }))
    const noun = lang === 'ar' ? 'خامة' : 'material'
    expect(screen.getByText(tr('wiz.item', { n: 1, noun: lang === 'ar' ? noun : 'Material' }))).toBeInTheDocument()
    expect(screen.getByRole('button', { name: tr('wiz.addItem', { noun }) })).toBeInTheDocument()
    expect(screen.getByText(tr('photo.rfq.label', { noun }))).toBeInTheDocument()
    expect(screen.queryByText(new RegExp(lang === 'ar' ? 'قماش' : 'abric'))).toBeNull()
  })

  it('a sector with no wording falls back to the neutral item texts', async () => {
    mount()
    await user.click(await screen.findByRole('radio', { name: new RegExp(lang === 'ar' ? 'مدخلات' : 'Food') }))
    const noun = tr('sectorWording.itemNoun')
    const cap = lang === 'ar' ? noun : noun.charAt(0).toUpperCase() + noun.slice(1)
    expect(screen.getByText(tr('wiz.item', { n: 1, noun: cap }))).toBeInTheDocument()
    expect(screen.getByRole('button', { name: tr('wiz.addItem', { noun }) })).toBeInTheDocument()
  })

  it("a company with a sector does not pick it again: the form shows it as a read-only chip", async () => {
    useAuthStore.setState({ user: { company: { sectorId: 'tex' } }, isAuthenticated: true })
    try {
      mount()
      expect(await screen.findByTestId('sector-chip')).toHaveTextContent(lang === 'ar' ? 'منسوجات' : 'Textiles')
      expect(screen.queryByRole('radio')).toBeNull()
      // the textiles template is already in use (the fabric type field is on the same step)
      expect(await screen.findByText(lang === 'ar' ? 'نوع القماش' : 'Fabric type')).toBeInTheDocument()
    } finally {
      useAuthStore.setState({ user: null, isAuthenticated: false })
    }
  })

  it('a company in a closed sector can still prepare the request: the chip says coming soon', async () => {
    useAuthStore.setState({ user: { company: { sectorId: 'met' } }, isAuthenticated: true })
    try {
      mount()
      expect(await screen.findByTestId('sector-chip')).toHaveTextContent(tr('sector.comingSoon'))
      expect(screen.queryByRole('radio')).toBeNull()
    } finally {
      useAuthStore.setState({ user: null, isAuthenticated: false })
    }
  })

  it('a free-text request is described once: no second notes box', async () => {
    const all = await catalogService.getSectorTemplates()
    catalogService.getSectorTemplates.mockResolvedValueOnce(all.filter((x) => x.sectorCode === 'TEXTILES'))
    mount()
    await user.click(await screen.findByRole('radio', { name: new RegExp(lang === 'ar' ? 'معادن' : 'Metals') }))
    expect(screen.getByLabelText(tr('wiz.closed.describe'))).toBeInTheDocument()
    expect(screen.queryByLabelText(tr('wiz.notes'))).toBeNull()
  })

  it('the review shows only what was filled, with an Edit link, and no "not specified" noise', async () => {
    mount()
    await pickTextiles()
    await user.click(screen.getByRole('button', { name: lang === 'ar' ? 'منسوج' : 'Woven' }))
    await next()
    await user.type(screen.getByLabelText(tr('wiz.qty')), '100')
    await user.selectOptions(screen.getByLabelText(tr('wiz.governorate')), 'Cairo')
    await next()
    expect(screen.queryByText(tr('wiz.notSpecified'))).toBeNull()
    await user.click(screen.getAllByRole('button', { name: tr('wiz.edit') })[0])
    stepLabel(1)
  })

  it('the product "Request a quote" prefill still works (name, supplier, quantity)', async () => {
    mount('/rfqs/new?materialName=Poplin&catId=cotton&qty=40&unit=kg&supplierName=Nile%20Textiles&supplierId=s1')
    expect(await screen.findByText('Poplin')).toBeInTheDocument()
    expect(screen.getByText('Nile Textiles')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: new RegExp(lang === 'ar' ? 'منسوجات' : 'Textiles') })).toHaveAttribute('aria-checked', 'true')
  })

  it("a product's template values pre-fill the whole wizard (spec step, quantity, unit, supplier)", async () => {
    mount({
      pathname: '/rfqs/new',
      state: { prefilledMaterial: {
        materialName: 'Cotton poplin', categoryId: 'tex', quantity: 40, unit: 'm',
        specValues: { fabricType: 'woven', material: 'cotton', gsm: '150', colour: 'white' },
        targetSupplierId: 's1', targetSupplierName: 'Nile Textiles',
      } },
    })
    const wovenName = lang === 'ar' ? 'منسوج' : 'Woven'
    expect(await screen.findByRole('button', { name: wovenName })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: lang === 'ar' ? 'قطن' : 'Cotton' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByLabelText(lang === 'ar' ? 'الوزن (جم/م٢)' : 'Weight (GSM)')).toHaveValue(150)
    expect(screen.getByLabelText(lang === 'ar' ? 'اللون' : 'Colour')).toHaveValue('white')
    // Next works straight away: the required fabric type is already there
    await next()
    stepLabel(2)
    expect(screen.getByLabelText(tr('wiz.qty'))).toHaveValue(40)
    expect(screen.getByText('Nile Textiles')).toBeInTheDocument()
  })

  it("a stored value that is not an option shows as the 'Other' answer", async () => {
    mount({ pathname: '/rfqs/new', state: { prefilledMaterial: { materialName: 'Silk', categoryId: 'tex', specValues: { fabricType: 'woven', material: 'silk' } } } })
    await screen.findByRole('button', { name: lang === 'ar' ? 'منسوج' : 'Woven' })
    expect(screen.getByDisplayValue('silk')).toBeInTheDocument()
  })
})
