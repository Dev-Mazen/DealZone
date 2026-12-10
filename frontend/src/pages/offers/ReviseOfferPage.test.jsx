import { describe, it, expect, vi, beforeEach } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { rfqService } from '../../shared/api/services/rfqService'
import { offerService } from '../../shared/api/services/offerService'
import { useUIStore } from '../../store/uiStore'
import { translations } from '../../hooks/useTranslation'
import { validityEndOf } from '../../shared/validation/quoteSchema'
import ReviseOfferPage from './ReviseOfferPage'

vi.mock('../../hooks/useToast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn() }) }))
vi.mock('../../shared/api/services/photoService', () => ({
  photoService: { uploadOffer: vi.fn(), listOffer: vi.fn(async () => []), listRfq: vi.fn(async () => []), rfqBlob: vi.fn() },
}))
vi.mock('../../shared/api/services/rfqService', () => ({ rfqService: { get: vi.fn() } }))
vi.mock('../../shared/api/services/offerService', () => ({ offerService: { get: vi.fn(), revise: vi.fn() } }))
vi.mock('../../shared/api/services/catalogService', () => ({
  catalogService: {
    getUnits: vi.fn(async () => []),
    getCategories: vi.fn(async () => [{ id: 'sec', parentCategoryId: null, subCategories: [] }]),
    getSectorTemplates: vi.fn(async () => [{ sectorId: 'sec', fields: [{ key: 'gsm', type: 'number', required: false, labelEn: 'Weight (GSM)', labelAr: 'الوزن (جم/م٢)' }] }]),
  },
}))
vi.mock('../../shared/api/services/referenceService', () => ({ referenceService: { getGovernorates: vi.fn(async () => []) } }))

const rfq = { id: 'rfq-1', items: [{ id: 'line-1', materialName: 'Cotton poplin', categoryId: 'sec', quantity: 10, specValues: { gsm: '150' }, specDisplay: [] }] }
const offer = {
  id: 'offer-1', rfqId: 'rfq-1', status: 'Submitted', deliveryLeadTimeDays: 10, paymentTerms: '', notes: '', submittedAtUtc: '2026-12-01T10:00:00Z',
  validityDateUtc: validityEndOf(21).toISOString(),
  terms: { depositPercent: 30, deliveryScope: 'AllEgypt', deliveryCost: 50, deliveryGovernorates: [] },
  items: [{ id: 'oi-1', rfqItemId: 'line-1', rfqItemMaterialName: 'Cotton poplin', unitPrice: 20, offeredQuantity: 6, requestedQuantity: 10, notes: '', isAlternative: true, alternativeSpecValues: { gsm: '170' } }],
}

describe.each(['en', 'ar'])('ReviseOfferPage in %s', (lang) => {
  const tr = (k) => translations[lang][k]
  beforeEach(() => {
    cleanup()
    vi.clearAllMocks()
    useUIStore.setState({ language: lang })
    rfqService.get.mockResolvedValue(rfq)
    offerService.get.mockResolvedValue(offer)
    offerService.revise.mockResolvedValue({ id: 'offer-2' })
  })

  it('refills the earlier quote (days, partial quantity, alternative) and sends the revision', async () => {
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={['/offers/offer-1/revise']}>
          <Routes>
            <Route path="/offers/:offerId/revise" element={<ReviseOfferPage />} />
            <Route path="/offers/:id/revisions" element={<p>Revisions</p>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    await screen.findByTestId('offer-item-card')
    expect(document.getElementById('quote-validity')).toHaveValue(21)
    expect(document.getElementById('quote-lead-time')).toHaveValue(10)
    expect(document.querySelector('input[name$=".offeredQuantity"]')).toHaveValue(6)
    expect(await screen.findByTestId('alt-editor')).toBeInTheDocument()
    fireEvent.change(document.querySelector('input[name$=".unitPrice"]'), { target: { value: '18.5' } })
    fireEvent.change(document.querySelector('textarea[name="changeSummary"]'), { target: { value: 'Lower price now' } })
    fireEvent.click(screen.getByRole('button', { name: tr('quote.revise.submit') }))
    await screen.findByText('Revisions')
    await waitFor(() => expect(offerService.revise).toHaveBeenCalledTimes(1))
    const body = offerService.revise.mock.calls[0][1]
    expect(body.items[0]).toMatchObject({ rfqItemId: 'line-1', unitPrice: 18.5, offeredQuantity: 6, isAlternative: true, alternativeSpecValues: { gsm: '170' } })
    expect(body.validityDateUtc).toBe(validityEndOf(21).toISOString())
  })
})
