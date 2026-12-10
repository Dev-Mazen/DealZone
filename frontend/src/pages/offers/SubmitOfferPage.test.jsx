import { Profiler } from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route, Link } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { rfqService } from '../../shared/api/services/rfqService'
import { offerService } from '../../shared/api/services/offerService'
import { photoService } from '../../shared/api/services/photoService'
import { catalogService } from '../../shared/api/services/catalogService'
import { useUIStore } from '../../store/uiStore'
import { translations } from '../../hooks/useTranslation'
import { validityEndOf } from '../../shared/validation/quoteSchema'
import SubmitOfferPage from './SubmitOfferPage'

const permission = vi.hoisted(() => ({ canSubmitOffers: true }))
vi.mock('../../hooks/usePermissions', () => ({ usePermissions: () => permission }))
const toastApi = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn() }))
vi.mock('../../hooks/useToast', () => ({ useToast: () => toastApi }))
vi.mock('../../shared/api/services/photoService', () => ({ photoService: { uploadOffer: vi.fn(), listOffer: vi.fn(async () => []), listRfq: vi.fn(async () => []), rfqBlob: vi.fn(async () => { throw new Error('no image in tests') }) } }))
vi.mock('../../shared/api/services/rfqService', () => ({ rfqService: { get: vi.fn() } }))
vi.mock('../../shared/api/services/offerService', () => ({ offerService: { create: vi.fn() } }))
vi.mock('../../shared/api/services/catalogService', () => ({ catalogService: { getUnits: vi.fn(async () => []), getCategories: vi.fn(async () => []), getSectorTemplates: vi.fn(async () => []) } }))
vi.mock('../../shared/api/services/referenceService', () => ({
  referenceService: {
    getGovernorates: vi.fn(async () => [
      { code: 'cairo', nameAr: 'القاهرة', nameEn: 'Cairo', countryCode: 'EG', isActive: true, sortOrder: 10 },
      { code: 'giza', nameAr: 'الجيزة', nameEn: 'Giza', countryCode: 'EG', isActive: true, sortOrder: 20 },
      { code: 'alexandria', nameAr: 'الإسكندرية', nameEn: 'Alexandria', countryCode: 'EG', isActive: true, sortOrder: 30 },
    ]),
  },
}))

const rfq = {
  id: 'rfq-1', status: 'Published', rfqNumber: 'RFQ-1', deliveryGovernorate: 'Cairo',
  items: [
    { id: 'line-1', materialNameEn: 'Cotton', materialNameAr: 'قطن', quantity: 5, targetPricePerUnit: 20 },
    { id: 'line-2', materialNameEn: 'Polyester', materialNameAr: 'بوليستر', quantity: 3 },
  ],
}
const prices = () => document.querySelectorAll('input[name$=".unitPrice"]')

function mount(onRender = () => {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/rfqs/rfq-1/submit-offer']}>
        <Link to="/rfqs/rfq-2/submit-offer">Next RFQ</Link>
        <Profiler id="offer" onRender={onRender}>
          <Routes>
            <Route path="/rfqs/:rfqId/submit-offer" element={<SubmitOfferPage />} />
            <Route path="/rfqs/:rfqId" element={<p>RFQ detail</p>} />
          </Routes>
        </Profiler>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return client
}

describe.each(['en', 'ar'])('SubmitOfferPage in %s', (lang) => {
  const tr = (k) => translations[lang][k]
  const pricingHeading = () => screen.findByRole('heading', { name: tr('quote.pricing.title') })
  const byLabel = (k) => screen.getByLabelText(new RegExp(tr(k).replace(/[()%/]/g, '.')))

  beforeEach(() => {
    cleanup()
    vi.clearAllMocks()
    useUIStore.setState({ language: lang })
    permission.canSubmitOffers = true
    rfqService.get.mockResolvedValue(rfq)
    offerService.create.mockResolvedValue({ id: 'offer-1' })
    catalogService.getUnits.mockResolvedValue([])
  })

  it('renders every pricing row in the first form commit after loading', async () => {
    let resolveRfq
    rfqService.get.mockReturnValue(new Promise((resolve) => { resolveRfq = resolve }))
    const committedRowCounts = []
    mount(() => {
      if (document.querySelector('form')) committedRowCounts.push(prices().length)
    })
    expect(document.querySelector('form')).toBeNull()
    await act(async () => resolveRfq(rfq))
    await pricingHeading()
    expect(committedRowCounts.length).toBeGreaterThan(0)
    expect(committedRowCounts.every((count) => count === 2)).toBe(true)
    expect(prices()[0]).toHaveValue(20)
    // no English left in the Arabic page
    if (lang === 'ar') {
      expect(screen.queryByText(/Submit Offer|Your Pricing|Payment Terms|Offer Valid Until/)).toBeNull()
      expect(screen.getAllByText('قطن').length).toBeGreaterThan(0)
    }
  })

  it('shows the item name the API returns (materialName), in both languages', async () => {
    rfqService.get.mockResolvedValue({
      ...rfq,
      items: [{ id: 'line-1', materialName: 'Cotton poplin 150 GSM', quantity: 5 }, { id: 'line-2', materialName: 'Linen', quantity: 3 }],
    })
    mount()
    await pricingHeading()
    expect(screen.getAllByText(/Cotton poplin 150 GSM/).length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText(/Linen/).length).toBeGreaterThanOrEqual(1)
  })

  it('price accepts up to 2 decimals', () => {
    // the input allows cents; the schema rule is covered in quoteSchema.test.jsx
    mount()
    return pricingHeading().then(() => {
      expect(prices()[0]).toHaveAttribute('step', '0.01')
      expect(prices()[0]).toHaveAttribute('inputmode', 'decimal')
    })
  })

  it('keeps entered prices and terms when the same RFQ refreshes', async () => {
    const client = mount()
    await pricingHeading()
    fireEvent.change(prices()[0], { target: { value: '75.5' } })
    fireEvent.change(document.getElementById('quote-payment-note'), { target: { value: 'Net 30' } })
    await act(async () => client.setQueryData(['rfq', 'rfq-1'], { ...rfq, deliveryGovernorate: 'Giza' }))
    await screen.findByText(new RegExp(lang === 'ar' ? 'الجيزة' : 'Giza'))
    expect(prices()[0]).toHaveValue(75.5)
    expect(document.getElementById('quote-payment-note')).toHaveValue('Net 30')
  })

  it('waits for unit labels before mounting the form', async () => {
    let resolveUnits
    catalogService.getUnits.mockReturnValue(new Promise((resolve) => { resolveUnits = resolve }))
    const client = mount()
    await waitFor(() => expect(client.getQueryData(['rfq', 'rfq-1'])).toEqual(rfq))
    expect(document.querySelector('form')).toBeNull()
    await act(async () => resolveUnits([]))
    await pricingHeading()
    expect(prices()).toHaveLength(2)
  })

  it('initializes a fresh form when navigating to another RFQ', async () => {
    rfqService.get.mockImplementation(async (id) => (id === 'rfq-1' ? rfq : {
      ...rfq, id, items: [{ id: 'line-3', materialNameEn: 'Linen', quantity: 9, targetPricePerUnit: 40 }],
    }))
    mount()
    await pricingHeading()
    fireEvent.change(prices()[0], { target: { value: '75' } })
    fireEvent.click(screen.getByRole('link', { name: 'Next RFQ' }))
    await waitFor(() => expect(prices()).toHaveLength(1))
    expect(prices()[0]).toHaveValue(40)
  })

  it('submits the quote with deposit, delivery scope, governorates, cost and notes', async () => {
    mount()
    await pricingHeading()
    fireEvent.change(prices()[1], { target: { value: '30.25' } })
    fireEvent.change(document.getElementById('quote-validity'), { target: { value: '14' } })
    fireEvent.click(screen.getByRole('button', { name: tr('payPlan.preset.custom') }))
    fireEvent.change(document.getElementById('quote-deposit'), { target: { value: '40' } })
    fireEvent.change(document.getElementById('quote-balance-days'), { target: { value: '10' } })
    fireEvent.click(screen.getByLabelText(tr('quote.deliveryScope.SelectedGovernorates')))
    fireEvent.click(await screen.findByLabelText(lang === 'ar' ? 'القاهرة' : 'Cairo'))
    fireEvent.change(document.getElementById('quote-delivery-cost'), { target: { value: '150' } })
    fireEvent.change(document.getElementById('quote-notes'), { target: { value: 'Ready stock' } })
    fireEvent.click(screen.getByRole('button', { name: tr('quote.submit') }))
    await screen.findByText('RFQ detail')
    expect(offerService.create).toHaveBeenCalledExactlyOnceWith('rfq-1', {
      deliveryLeadTimeDays: 7, paymentTerms: '', validityDateUtc: validityEndOf(14).toISOString(), notes: 'Ready stock',
      depositPercent: 40, balanceDueDays: 10, deliveryScope: 'SelectedGovernorates', deliveryGovernorateCodes: ['cairo'], deliveryCost: 150, shippingIncluded: false,
      items: [
        { rfqItemId: 'line-1', unitPrice: 20, offeredQuantity: 5, notes: undefined },
        { rfqItemId: 'line-2', unitPrice: 30.25, offeredQuantity: 3, notes: undefined },
      ],
    })
  })

  const submitWithPhotos = async (files) => {
    mount()
    await pricingHeading()
    fireEvent.change(document.getElementById('quote-validity'), { target: { value: '14' } })
    fireEvent.click(screen.getByLabelText(tr('quote.deliveryScope.AllEgypt')))
    fireEvent.change(prices()[1], { target: { value: '30' } })
    fireEvent.change(document.getElementById('quote-delivery-cost'), { target: { value: '100' } })
    if (files.length) {
      fireEvent.change(screen.getByTestId('photo-input'), { target: { files } })
      await waitFor(() => expect(screen.getAllByTestId('photo-thumb')).toHaveLength(files.length))
    }
    fireEvent.click(screen.getByRole('button', { name: tr('quote.submit') }))
    await screen.findByText('RFQ detail')
  }
  const photo = (name) => new File([new Uint8Array(50)], name, { type: 'image/png' })

  it('the sample photos are optional: a quote with none uploads nothing', async () => {
    await submitWithPhotos([])
    expect(offerService.create).toHaveBeenCalledTimes(1)
    expect(photoService.uploadOffer).not.toHaveBeenCalled()
    expect(screen.queryByText(tr('photo.add'))).toBeNull()
  })

  it('uploads the sample photos to the new quote after it is submitted', async () => {
    photoService.uploadOffer.mockResolvedValue({ id: 'ph-1' })
    await submitWithPhotos([photo('sample.png'), photo('stock.png')])
    expect(photoService.uploadOffer).toHaveBeenCalledTimes(2)
    expect(photoService.uploadOffer.mock.calls[0][0]).toBe('offer-1')
    expect(toastApi.warning).not.toHaveBeenCalled()
  })

  it('a photo that fails does not undo the submitted quote', async () => {
    photoService.uploadOffer.mockRejectedValue(new Error('boom'))
    await submitWithPhotos([photo('sample.png')])
    expect(toastApi.warning).toHaveBeenCalledWith(tr('photo.someFailedQuote').replace('{count}', '1'))
  })

  it('warns when the selected governorates leave out the buyer, and for pickup', async () => {
    mount()
    await pricingHeading()
    fireEvent.click(screen.getByLabelText(tr('quote.deliveryScope.SelectedGovernorates')))
    fireEvent.click(await screen.findByLabelText(lang === 'ar' ? 'الإسكندرية' : 'Alexandria'))
    expect(await screen.findByRole('alert')).toHaveTextContent(tr('quote.warn.notBuyerGovernorate'))
    fireEvent.click(screen.getByLabelText(tr('quote.deliveryScope.WarehousePickup')))
    expect(await screen.findByRole('alert')).toHaveTextContent(tr('quote.warn.pickup'))
    fireEvent.click(screen.getByLabelText(tr('quote.deliveryScope.AllEgypt')))
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
  })

  it('blocks submit without a delivery scope and shows the translated error', async () => {
    mount()
    await pricingHeading()
    fireEvent.change(document.getElementById('quote-validity'), { target: { value: '14' } })
    fireEvent.click(screen.getByRole('button', { name: tr('quote.submit') }))
    expect(await screen.findByText(tr('quote.deliveryScope.required'))).toBeInTheDocument()
    expect(offerService.create).not.toHaveBeenCalled()
  })

  describe('lines: spec card, partial quantity, alternative, durations', () => {
    const richRfq = {
      ...rfq,
      items: [
        { id: 'line-1', materialName: 'Cotton poplin', categoryId: 'sec', quantity: 5, unitCode: 'm', specValues: { gsm: '150', colour: 'unsure' },
          specDisplay: [
            { key: 'gsm', labelEn: 'Weight (GSM)', labelAr: 'الوزن (جم/م٢)', value: '150' },
            { key: 'colour', labelEn: 'Colour', labelAr: 'اللون', value: 'unsure', valueEn: 'Not sure', valueAr: 'مش متأكد' },
          ] },
        { id: 'line-2', materialName: 'Linen', categoryId: 'sec', quantity: 3, specValues: {} },
      ],
    }
    const gsmLabel = () => (lang === 'ar' ? 'الوزن (جم/م٢)' : 'Weight (GSM)')
    const fillRest = () => {
      fireEvent.change(prices()[0], { target: { value: '20' } })
      fireEvent.change(prices()[1], { target: { value: '30' } })
      fireEvent.click(screen.getByLabelText(tr('quote.deliveryScope.AllEgypt')))
      fireEvent.change(document.getElementById('quote-delivery-cost'), { target: { value: '100' } })
    }
    const quantities = () => document.querySelectorAll('input[name$=".offeredQuantity"]')
    const send = () => fireEvent.click(screen.getByRole('button', { name: tr('quote.submit') }))

    beforeEach(() => {
      rfqService.get.mockResolvedValue(richRfq)
      catalogService.getCategories.mockResolvedValue([{ id: 'sec', parentCategoryId: null, subCategories: [] }])
      catalogService.getSectorTemplates.mockResolvedValue([
        { sectorId: 'sec', fields: [{ key: 'gsm', type: 'number', required: false, labelEn: 'Weight (GSM)', labelAr: 'الوزن (جم/م٢)' }] },
      ])
    })

    it("shows the buyer's spec values beside each item, with Not sure where chosen, and the RFQ photos", async () => {
      photoService.listRfq.mockResolvedValue([{ id: 'p1' }])
      mount()
      await pricingHeading()
      const card = screen.getAllByTestId('buyer-spec-card')[0]
      expect(card).toHaveTextContent(gsmLabel())
      expect(card).toHaveTextContent('150')
      expect(card).toHaveTextContent(lang === 'ar' ? 'مش متأكد' : 'Not sure')
      await waitFor(() => expect(photoService.listRfq).toHaveBeenCalledWith('rfq-1'))
      expect(await screen.findByTestId('rfq-photos')).toBeInTheDocument()
    })

    it('available quantity defaults to the full amount; a lower one is sent as a partial offer', async () => {
      mount()
      await pricingHeading()
      expect(quantities()[0]).toHaveValue(5)
      fireEvent.change(quantities()[0], { target: { value: '3' } })
      expect(await screen.findByText(tr('quote.qty.partial').replace('{offered}', '3').replace('{requested}', '5').replace('{unit}', 'm'))).toBeInTheDocument()
      fillRest()
      send()
      await screen.findByText('RFQ detail')
      expect(offerService.create.mock.calls[0][1].items[0]).toMatchObject({ rfqItemId: 'line-1', offeredQuantity: 3, unitPrice: 20 })
      expect(offerService.create.mock.calls[0][1].items[0].isAlternative).toBeUndefined()
    })

    it('blocks a quantity above what was requested, beside the field', async () => {
      mount()
      await pricingHeading()
      fillRest()
      fireEvent.change(quantities()[0], { target: { value: '6' } })
      send()
      expect(await screen.findByText(tr('quote.qty.tooHigh'))).toBeInTheDocument()
      expect(offerService.create).not.toHaveBeenCalled()
    })

    it('"I have an alternative" lets the supplier change a spec value, and sends only what changed', async () => {
      mount()
      await pricingHeading()
      fillRest()
      fireEvent.click(screen.getAllByLabelText(new RegExp(tr('quote.alt.toggle')))[0])
      const editor = await screen.findByTestId('alt-editor')
      expect(editor).toBeInTheDocument()
      const gsm = await screen.findByRole('spinbutton', { name: gsmLabel() })
      expect(gsm).toHaveValue(150) // starts from the buyer value
      send()
      expect(await screen.findByText(tr('quote.alt.none'))).toBeInTheDocument()
      expect(offerService.create).not.toHaveBeenCalled()
      fireEvent.change(gsm, { target: { value: '170' } })
      send()
      await screen.findByText('RFQ detail')
      const [first, second] = offerService.create.mock.calls[0][1].items
      expect(first).toMatchObject({ isAlternative: true, alternativeSpecValues: { gsm: '170' } })
      expect(second.isAlternative).toBeUndefined()
    })

    it('durations are chips plus a free number: the chip fills the number, any number works', async () => {
      mount()
      await pricingHeading()
      const lead = document.getElementById('quote-lead-time')
      expect(lead).toHaveValue(7)
      fireEvent.click(screen.getAllByRole('button', { name: new RegExp(`^${(lang === 'ar' ? '١٤|14' : '14')} `) })[0])
      expect(lead).toHaveValue(14)
      fireEvent.change(lead, { target: { value: '45' } })
      expect(lead).toHaveValue(45)
      const validity = document.getElementById('quote-validity')
      fireEvent.change(validity, { target: { value: '60' } })
      fillRest()
      send()
      await screen.findByText('RFQ detail')
      expect(offerService.create.mock.calls[0][1]).toMatchObject({ deliveryLeadTimeDays: 45, validityDateUtc: validityEndOf(60).toISOString() })
    })
  })

  describe('payment plan', () => {
    const fillRest = () => {
      fireEvent.change(prices()[1], { target: { value: '30' } })
      fireEvent.click(screen.getByLabelText(tr('quote.deliveryScope.AllEgypt')))
      fireEvent.change(document.getElementById('quote-delivery-cost'), { target: { value: '100' } })
    }
    const send = () => fireEvent.click(screen.getByRole('button', { name: tr('quote.submit') }))
    const sentTerms = () => offerService.create.mock.calls[0][1]

    it('defaults to 30% deposit / 70% on delivery, shown as a sentence', async () => {
      mount()
      await pricingHeading()
      expect(screen.getByRole('button', { name: tr('payPlan.preset.p30') })).toHaveAttribute('aria-pressed', 'true')
      expect(screen.getByTestId('plan-summary')).toHaveTextContent(tr('payPlan.split').replace('{deposit}', '30').replace('{balance}', '70'))
      fillRest()
      send()
      await screen.findByText('RFQ detail')
      expect(sentTerms()).toMatchObject({ depositPercent: 30, balanceDueDays: 0 })
    })

    it.each([
      ['allOnDelivery', 0, 0],
      ['p50', 50, 0],
      ['allUpfront', 100, null],
    ])('the %s preset sends deposit %s and balance timing %s', async (id, deposit, days) => {
      mount()
      await pricingHeading()
      fireEvent.click(screen.getByRole('button', { name: tr(`payPlan.preset.${id}`) }))
      expect(screen.getByRole('button', { name: tr(`payPlan.preset.${id}`) })).toHaveAttribute('aria-pressed', 'true')
      fillRest()
      send()
      await screen.findByText('RFQ detail')
      expect(sentTerms()).toMatchObject({ depositPercent: deposit, balanceDueDays: days })
    })

    it('custom split: any deposit and "X days after delivery" with a free number; the note stays optional', async () => {
      mount()
      await pricingHeading()
      fireEvent.click(screen.getByRole('button', { name: tr('payPlan.preset.custom') }))
      fireEvent.change(document.getElementById('quote-deposit'), { target: { value: '25' } })
      fireEvent.change(document.getElementById('quote-balance-days'), { target: { value: '21' } })
      expect(screen.getByTestId('plan-summary')).toHaveTextContent(tr('payPlan.splitAfter').replace('{deposit}', '25').replace('{balance}', '75').replace('{days}', '21'))
      fireEvent.change(document.getElementById('quote-payment-note'), { target: { value: 'InstaPay' } })
      fillRest()
      send()
      await screen.findByText('RFQ detail')
      expect(sentTerms()).toMatchObject({ depositPercent: 25, balanceDueDays: 21, paymentTerms: 'InstaPay' })
    })

    it('custom split rejects a deposit above 100 beside the field', async () => {
      mount()
      await pricingHeading()
      fireEvent.click(screen.getByRole('button', { name: tr('payPlan.preset.custom') }))
      fireEvent.change(document.getElementById('quote-deposit'), { target: { value: '120' } })
      fillRest()
      send()
      expect(await screen.findByText(tr('quote.deposit.invalid'))).toBeInTheDocument()
      expect(offerService.create).not.toHaveBeenCalled()
    })
  })

  it.each(['permission', 'status'])('does not mount a form when blocked by %s', async (gate) => {
    permission.canSubmitOffers = gate !== 'permission'
    if (gate === 'status') rfqService.get.mockResolvedValue({ ...rfq, status: 'Closed' })
    mount()
    await screen.findByText(tr(gate === 'permission' ? 'quote.noPermission' : 'quote.rfqClosed'))
    expect(document.querySelector('form')).toBeNull()
    expect(offerService.create).not.toHaveBeenCalled()
  })
})
