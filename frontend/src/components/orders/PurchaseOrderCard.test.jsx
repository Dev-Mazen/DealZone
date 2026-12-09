import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useUIStore } from '../../store/uiStore'
import { translations } from '../../hooks/useTranslation'

vi.mock('../../shared/api/services/dealService', () => ({
  dealService: { getPurchaseOrder: vi.fn(), downloadPurchaseOrderPdf: vi.fn() },
}))
vi.mock('../../hooks/useToast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }))

import { dealService } from '../../shared/api/services/dealService'
import PurchaseOrderCard from './PurchaseOrderCard'

const po = (over = {}) => ({
  id: 'p1', dealId: 'd1', number: 'DZ-0007', status: 'Active', issuedAtUtc: '2026-12-09T10:00:00Z',
  confirmedByBuyer: true, confirmedBySupplier: false, locked: false, contactVisible: false,
  terms: { total: 120650, depositPercent: 30, depositAmount: 36195 }, previousNumbers: [], ...over,
})

const renderCard = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <PurchaseOrderCard dealId="d1" />
    </QueryClientProvider>
  )

describe.each(['ar', 'en'])('PurchaseOrderCard in %s', (lang) => {
  const tr = (k) => translations[lang][k]
  beforeEach(() => {
    cleanup()
    vi.clearAllMocks()
    useUIStore.setState({ language: lang })
    globalThis.URL.createObjectURL = vi.fn(() => 'blob:x')
    globalThis.URL.revokeObjectURL = vi.fn()
  })

  it('shows the PO number, waiting state and the hidden-contact note before both confirm', async () => {
    dealService.getPurchaseOrder.mockResolvedValue(po())
    renderCard()
    expect(await screen.findByText('DZ-0007')).toBeInTheDocument()
    expect(screen.getByText(tr('po.card.awaitingConfirmations'))).toBeInTheDocument()
    expect(screen.getByText(tr('po.card.contactHidden'))).toBeInTheDocument()
  })

  it('shows locked state and the "no edits, reissue" hint after both confirm', async () => {
    dealService.getPurchaseOrder.mockResolvedValue(po({ locked: true, contactVisible: true, previousNumbers: [{ number: 'DZ-0003' }] }))
    renderCard()
    expect(await screen.findByText(tr('po.card.lockedHint'))).toBeInTheDocument()
    expect(screen.queryByText(tr('po.card.contactHidden'))).toBeNull()
    expect(screen.getByText(/DZ-0003/)).toBeInTheDocument()
  })

  it('downloads the PDF in the chosen language', async () => {
    dealService.getPurchaseOrder.mockResolvedValue(po())
    dealService.downloadPurchaseOrderPdf.mockResolvedValue(new Blob(['%PDF']))
    renderCard()
    fireEvent.click(await screen.findByText(tr('po.card.downloadAr')))
    await waitFor(() => expect(dealService.downloadPurchaseOrderPdf).toHaveBeenCalledWith('d1', 'ar'))
    fireEvent.click(screen.getByText(tr('po.card.downloadEn')))
    await waitFor(() => expect(dealService.downloadPurchaseOrderPdf).toHaveBeenCalledWith('d1', 'en'))
  })
})
