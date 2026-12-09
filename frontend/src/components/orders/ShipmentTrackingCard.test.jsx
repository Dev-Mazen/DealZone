import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useUIStore } from '../../store/uiStore'
import { translations } from '../../hooks/useTranslation'

vi.mock('../../shared/api/services/dealService', () => ({
  dealService: {
    getTracking: vi.fn(),
    openShipment: vi.fn(),
    updateShipment: vi.fn(),
    downloadShipmentPhoto: vi.fn(),
  },
}))
vi.mock('../../hooks/useToast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }))

import { dealService } from '../../shared/api/services/dealService'
import ShipmentTrackingCard, { localInputToIso } from './ShipmentTrackingCard'

const shipment = {
  id: 's1', dealId: 'd1', dealNumber: 'DZ-0001', shipmentNumber: 'SHIP-202612-ABC123', status: 'OutForDelivery', source: 'LiveLink',
  eta: '2026-12-10T12:00:00Z', lastUpdateAt: '2026-12-09T10:00:00Z',
  driverName: 'Ahmed Ali', driverPhone: '+201001234567', vehiclePlate: 'ABC 1234', liveLocationUrl: 'https://wa.me/201001234567',
  driverDetailsVisible: true, canUpdate: false, canConfirmReceipt: false, nextStatuses: [],
  timeline: [
    { id: 'e1', status: 'Preparing', timestamp: '2026-12-09T09:00:00Z', note: null, hasPhoto: false, origin: 'Supplier' },
    { id: 'e2', status: 'OutForDelivery', timestamp: '2026-12-09T10:00:00Z', note: 'on the way', hasPhoto: true, origin: 'Supplier' },
  ],
}

const renderCard = (props = {}) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ShipmentTrackingCard dealId="d1" {...props} />
    </QueryClientProvider>
  )

describe('localInputToIso', () => {
  it('turns a datetime-local value into ISO and ignores bad input', () => {
    expect(localInputToIso('')).toBe('')
    expect(localInputToIso('not a date')).toBe('')
    expect(localInputToIso('2026-12-10T14:30')).toMatch(/^2026-12-10T\d\d:30:00\.000Z$/)
  })
})

describe.each(['ar', 'en'])('ShipmentTrackingCard in %s', (lang) => {
  const tr = (k) => translations[lang][k]

  beforeEach(() => {
    cleanup()
    vi.clearAllMocks()
    useUIStore.setState({ language: lang })
  })

  it('renders nothing when there is no shipment and none can be opened', async () => {
    dealService.getTracking.mockResolvedValue({ canOpen: false, isSupplier: false, shipments: [] })
    const { container } = renderCard()
    await waitFor(() => expect(dealService.getTracking).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })

  it('supplier can start a shipment when the API says so', async () => {
    dealService.getTracking.mockResolvedValue({ canOpen: true, isSupplier: true, shipments: [] })
    dealService.openShipment.mockResolvedValue(shipment)
    renderCard()
    fireEvent.click(await screen.findByRole('button', { name: tr('shipTrack.open') }))
    await waitFor(() => expect(dealService.openShipment).toHaveBeenCalledWith('d1'))
  })

  it('buyer sees one timeline, the driver, and the live-location button as a safe link', async () => {
    dealService.getTracking.mockResolvedValue({ canOpen: false, isSupplier: false, shipments: [shipment] })
    renderCard()
    expect(await screen.findByText('Ahmed Ali')).toBeInTheDocument()
    expect(screen.getByRole('list', { name: tr('shipTrack.timeline') }).children).toHaveLength(2)
    const link = screen.getByRole('link', { name: tr('shipTrack.liveLink.see') })
    expect(link).toHaveAttribute('href', 'https://wa.me/201001234567')
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'))
    expect(screen.getByText(tr('shipTrack.status.Preparing'))).toBeInTheDocument()
    expect(screen.queryByText(tr('shipTrack.hidden'))).not.toBeInTheDocument()
  })

  it('hides driver data and the link, and explains why, when the API withholds them', async () => {
    dealService.getTracking.mockResolvedValue({
      canOpen: false, isSupplier: false,
      shipments: [{ ...shipment, driverName: null, driverPhone: null, vehiclePlate: null, liveLocationUrl: null, driverDetailsVisible: false }],
    })
    renderCard()
    expect(await screen.findByText(tr('shipTrack.hidden'))).toBeInTheDocument()
    expect(screen.queryByText('Ahmed Ali')).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: tr('shipTrack.liveLink.see') })).not.toBeInTheDocument()
  })

  it('buyer is asked to confirm receipt after the supplier marks Delivered; the shipment alone completes nothing', async () => {
    const onConfirmReceipt = vi.fn()
    dealService.getTracking.mockResolvedValue({
      canOpen: false, isSupplier: false, shipments: [{ ...shipment, status: 'Delivered', canConfirmReceipt: true }],
    })
    renderCard({ onConfirmReceipt })
    expect(await screen.findByText(tr('shipTrack.confirmReceipt'))).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: tr('shipTrack.confirmReceipt.button') }))
    expect(onConfirmReceipt).toHaveBeenCalledTimes(1)
    expect(dealService.updateShipment).not.toHaveBeenCalled()
  })

  it('supplier updates the status with one tap; OutForDelivery asks for the driver first', async () => {
    dealService.getTracking.mockResolvedValue({
      canOpen: false, isSupplier: true,
      shipments: [{ ...shipment, status: 'Preparing', canUpdate: true, nextStatuses: ['OutForDelivery', 'InTransit'], liveLocationUrl: null }],
    })
    dealService.updateShipment.mockResolvedValue(shipment)
    renderCard()

    fireEvent.click(await screen.findByRole('button', { name: tr('shipTrack.action.InTransit') }))
    await waitFor(() => expect(dealService.updateShipment).toHaveBeenCalledWith('s1', { status: 'InTransit' }))

    fireEvent.click(screen.getByRole('button', { name: tr('shipTrack.action.OutForDelivery') }))
    expect(await screen.findByLabelText(tr('shipTrack.driverName'))).toBeInTheDocument()
    fireEvent.submit(screen.getByLabelText(tr('shipTrack.driverName')).closest('form'))
    expect(await screen.findByRole('alert')).toHaveTextContent(tr('shipment.driverRequired'))
    expect(dealService.updateShipment).toHaveBeenCalledTimes(1)
  })
})

describe('shipment translations', () => {
  it('has every status, action and error code in both languages', () => {
    const keys = [
      ...['Preparing', 'OutForDelivery', 'InTransit', 'Delayed', 'Delivered', 'Failed', 'Returned', 'Legacy'].map((s) => `shipTrack.status.${s}`),
      ...['Preparing', 'OutForDelivery', 'InTransit', 'Delayed', 'Delivered', 'Failed', 'Returned'].map((s) => `shipTrack.action.${s}`),
      ...['dealNotReady', 'alreadyActive', 'transitionInvalid', 'driverRequired', 'linkInvalid', 'linkDomain', 'providerUnavailable'].map((c) => `shipment.${c}`),
    ]
    for (const k of keys) {
      expect(translations.en[k], k).toBeTruthy()
      expect(translations.ar[k], k).toMatch(/[؀-ۿ]/)
    }
  })
})
