import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useUIStore } from '../../store/uiStore'
import { translations } from '../../hooks/useTranslation'
import { catalogService } from '../../shared/api/services/catalogService'
import DirectOrderCard from './DirectOrderCard'

vi.mock('../../hooks/useToast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }))
vi.mock('../../shared/api/services/catalogService', () => ({
  catalogService: { respondToOrder: vi.fn(async () => ({})), acceptOrderPrice: vi.fn(async () => ({})), declineOrder: vi.fn(async () => ({})) },
}))

const deal = (over = {}) => ({
  id: 'd1', dealSource: 'DirectPurchase', status: 'AwaitingQuotes',
  directOrder: { listedUnitPrice: 100, unitPrice: 100, quantity: 20, vatRate: 0.14, totalPrice: 2280, supplierNote: null },
  ...over,
})
const show = (d, viewer, onChanged = vi.fn()) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <DirectOrderCard deal={d} viewer={viewer} canAct onChanged={onChanged} />
    </QueryClientProvider>
  )

describe.each(['ar', 'en'])('DirectOrderCard in %s', (lang) => {
  const tr = (k) => translations[lang][k]
  beforeEach(() => { cleanup(); vi.clearAllMocks(); useUIStore.setState({ language: lang }) })

  it('supplier confirms as listed', async () => {
    const onChanged = vi.fn()
    show(deal(), 'supplier', onChanged)
    expect(screen.getByText(tr('directOrder.supplier.awaiting'))).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: tr('directOrder.supplier.confirm') }))
    await waitFor(() => expect(onChanged).toHaveBeenCalled())
    expect(catalogService.respondToOrder).toHaveBeenCalledWith('d1')
  })

  it('supplier sets a new price with a note; contact details in the note are blocked', async () => {
    show(deal(), 'supplier')
    fireEvent.click(screen.getByRole('button', { name: tr('directOrder.supplier.changePrice') }))
    fireEvent.change(screen.getByLabelText(tr('directOrder.newPriceLabel')), { target: { value: '110.5' } })
    fireEvent.change(screen.getByLabelText(tr('directOrder.noteLabel')), { target: { value: 'call 01012345678' } })
    fireEvent.click(screen.getByRole('button', { name: tr('directOrder.sendPrice') }))
    expect(screen.getByRole('alert')).toHaveTextContent(tr('negotiation.note.contact'))
    expect(catalogService.respondToOrder).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText(tr('directOrder.noteLabel')), { target: { value: 'Cotton went up' } })
    fireEvent.click(screen.getByRole('button', { name: tr('directOrder.sendPrice') }))
    await waitFor(() => expect(catalogService.respondToOrder).toHaveBeenCalledWith('d1', { unitPrice: 110.5, note: 'Cotton went up' }))
  })

  it('rejects a price with 3 decimals', () => {
    show(deal(), 'supplier')
    fireEvent.click(screen.getByRole('button', { name: tr('directOrder.supplier.changePrice') }))
    fireEvent.change(screen.getByLabelText(tr('directOrder.newPriceLabel')), { target: { value: '1.234' } })
    fireEvent.click(screen.getByRole('button', { name: tr('directOrder.sendPrice') }))
    expect(screen.getByRole('alert')).toHaveTextContent(tr('directOrder.priceInvalid'))
  })

  it('buyer sees the new price and accepts it', async () => {
    show(deal({ status: 'QuotesReceived', directOrder: { listedUnitPrice: 100, unitPrice: 110.5, quantity: 20, totalPrice: 2519.4, supplierNote: 'Cotton went up' } }), 'buyer')
    expect(screen.getByText(tr('directOrder.buyer.newPrice'))).toBeInTheDocument()
    expect(screen.getByText(tr('directOrder.supplierPrice'))).toBeInTheDocument()
    expect(screen.getByText('Cotton went up')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: tr('directOrder.buyer.accept') }))
    await waitFor(() => expect(catalogService.acceptOrderPrice).toHaveBeenCalledWith('d1'))
  })

  it('buyer waiting for the supplier can only cancel, with a reason', async () => {
    show(deal(), 'buyer')
    expect(screen.queryByRole('button', { name: tr('directOrder.supplier.confirm') })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: tr('directOrder.buyer.withdraw') }))
    fireEvent.click(screen.getByRole('button', { name: tr('directOrder.confirmCancel') }))
    expect(screen.getByRole('alert')).toHaveTextContent(tr('directOrder.reasonRequired'))
    fireEvent.change(screen.getByLabelText(tr('directOrder.reasonLabel')), { target: { value: 'Found it elsewhere' } })
    fireEvent.click(screen.getByRole('button', { name: tr('directOrder.confirmCancel') }))
    await waitFor(() => expect(catalogService.declineOrder).toHaveBeenCalledWith('d1', 'Found it elsewhere'))
  })

  it('shows nothing for RFQ deals or for a confirmed direct order at the listed price', () => {
    const { container } = show(deal({ dealSource: 'Rfq' }), 'buyer')
    expect(container.querySelector('[data-testid="direct-order-card"]')).toBeNull()
    cleanup()
    const r = show(deal({ status: 'Confirmed' }), 'buyer')
    expect(r.container.querySelector('[data-testid="direct-order-card"]')).toBeNull()
  })

  it('direct-order status names differ from the RFQ wording', () => {
    expect(tr('orderStatus.direct.AwaitingQuotes')).not.toBe(tr('orderStatus.AwaitingQuotes'))
  })
})
