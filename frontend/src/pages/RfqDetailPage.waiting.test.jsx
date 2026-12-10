import { describe, it, expect, vi, beforeEach } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { rfqService } from '../shared/api/services/rfqService'
import { useUIStore } from '../store/uiStore'
import { translations } from '../hooks/useTranslation'
import RfqDetailPage from './RfqDetailPage'

vi.mock('../hooks/usePermissions', () => ({ usePermissions: () => ({ canManageRfqs: true, canSubmitOffers: false }) }))
vi.mock('../hooks/useToast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn() }) }))
vi.mock('../hooks/useGovernorates', () => ({ useGovernorates: () => ({ place: (v) => v }) }))
vi.mock('../components/photos/ServerPhotos', () => ({ RfqPhotos: () => null, OfferPhotos: () => null }))
vi.mock('../shared/api/services/rfqService', () => ({
  rfqService: { get: vi.fn(), confirmDemand: vi.fn(), publish: vi.fn(), close: vi.fn(), cancel: vi.fn() },
}))
vi.mock('../shared/api/services/offerService', () => ({ offerService: { getForRfq: vi.fn(async () => []), getMyOfferForRfq: vi.fn() } }))

const base = {
  id: 'r1', rfqNumber: 'RFQ-1', title: 'Rebar', status: 'Published', isOwner: true, items: [],
  deliveryGovernorate: 'Cairo', deliveryCity: 'Cairo', currency: 'EGP', sectorClosed: false,
  closingDateUtc: '2026-12-20T00:00:00Z', createdAtUtc: '2026-12-01T00:00:00Z',
}

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/rfqs/r1']}>
        <Routes><Route path="/rfqs/:rfqId" element={<RfqDetailPage />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe.each(['en', 'ar'])('RFQ detail of a waiting demand (%s)', (lang) => {
  const tr = (k) => translations[lang][k]
  beforeEach(() => {
    cleanup()
    vi.clearAllMocks()
    useUIStore.setState({ language: lang })
  })

  it('while the sector is closed: status badge and the no-promise notice, no confirm button', async () => {
    rfqService.get.mockResolvedValue({ ...base, sectorClosed: true, displayStatus: 'WaitingForSector' })
    mount()
    expect(await screen.findByTestId('rfq-waiting-notice')).toHaveTextContent(tr('rfqDetail.waiting.body'))
    expect(screen.getAllByText(tr('status.rfq.WaitingForSector')).length).toBeGreaterThan(0)
    expect(screen.queryByTestId('rfq-confirm-demand')).toBeNull()
  })

  it('after the sector opens the buyer can confirm they still need it', async () => {
    rfqService.get.mockResolvedValue({ ...base, displayStatus: 'WaitingForConfirmation' })
    rfqService.confirmDemand.mockResolvedValue({ ...base, displayStatus: 'Published' })
    mount()
    expect(await screen.findByTestId('rfq-confirm-demand')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: tr('rfqDetail.confirmDemand.yes') }))
    await waitFor(() => expect(rfqService.confirmDemand).toHaveBeenCalledWith('r1'))
  })

  it('a normal published RFQ shows neither', async () => {
    rfqService.get.mockResolvedValue({ ...base, displayStatus: 'Published' })
    mount()
    await screen.findByText('RFQ-1')
    expect(screen.queryByTestId('rfq-waiting-notice')).toBeNull()
    expect(screen.queryByTestId('rfq-confirm-demand')).toBeNull()
  })
})
