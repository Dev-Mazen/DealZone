import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useUIStore } from '../../store/uiStore'
import { translations } from '../../hooks/useTranslation'

vi.mock('../../shared/api/services/photoService', () => ({
  photoService: { listOffer: vi.fn(), offerBlob: vi.fn(async () => new Blob(['x'])) },
}))
import { photoService } from '../../shared/api/services/photoService'
import OfferPhotoField from './OfferPhotoField'
import { OfferPhotos, RfqPhotos } from '../photos/ServerPhotos'

const wrap = (ui) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>)

describe.each(['ar', 'en'])('quote photos in %s', (lang) => {
  const tr = (k, p = {}) => Object.entries(p).reduce((s, [a, v]) => s.replace(`{${a}}`, v), translations[lang][k])
  beforeEach(() => {
    cleanup()
    vi.clearAllMocks()
    useUIStore.setState({ language: lang })
  })

  it('the quote form field is optional and counts photos kept from the revised quote against the limit', async () => {
    photoService.listOffer.mockResolvedValue([{ id: 'p1' }, { id: 'p2' }])
    const drafts = { items: [], add: vi.fn(), remove: vi.fn() }
    wrap(<OfferPhotoField drafts={drafts} carriedFromOfferId="o1" />)
    expect(await screen.findByText(tr('photo.carriedOver', { count: 2 }))).toBeInTheDocument()
    await waitFor(() => expect(screen.getByTestId('photo-count')).toHaveTextContent(tr('photo.count', { count: 0, max: 3 })))
    expect(screen.getByText(tr('photo.offer.label'))).toBeInTheDocument()
  })

  it('a new quote form has no carried photos and the full limit', () => {
    wrap(<OfferPhotoField drafts={{ items: [], add: vi.fn(), remove: vi.fn() }} />)
    expect(screen.getByTestId('photo-count')).toHaveTextContent(tr('photo.count', { count: 0, max: 5 }))
    expect(photoService.listOffer).not.toHaveBeenCalled()
  })

  it('the buyer sees nothing when the quote has no photos, and a gallery when it has', async () => {
    photoService.listOffer.mockResolvedValue([])
    const { container, rerender } = wrap(<OfferPhotos offerId="o1" />)
    await waitFor(() => expect(photoService.listOffer).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()

    cleanup()
    photoService.listOffer.mockResolvedValue([{ id: 'p1' }, { id: 'p2' }])
    wrap(<OfferPhotos offerId="o2" />)
    expect(await screen.findByTestId('offer-photos')).toHaveTextContent(tr('photo.offer.title'))
    expect(screen.getAllByTestId('photo-gallery')).toHaveLength(1)
    expect(rerender).toBeTypeOf('function')
  })

  it('RFQ photos show under their title when present', async () => {
    photoService.listRfq = vi.fn().mockResolvedValue([{ id: 'r1' }])
    photoService.rfqBlob = vi.fn(async () => new Blob(['x']))
    wrap(<RfqPhotos rfqId="r1" />)
    expect(await screen.findByTestId('rfq-photos')).toHaveTextContent(tr('photo.rfq.title'))
  })
})
