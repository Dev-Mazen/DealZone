import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useUIStore } from '../../store/uiStore'
import { translations } from '../../hooks/useTranslation'

vi.mock('../../shared/api/services/dealService', () => ({
  dealService: {
    getPayments: vi.fn(),
    uploadReceipt: vi.fn(),
    confirmReceipt: vi.fn(),
    markReceiptNotReceived: vi.fn(),
    downloadReceipt: vi.fn(),
  },
}))
vi.mock('../../hooks/useToast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }))

import { dealService } from '../../shared/api/services/dealService'
import PaymentReceiptsCard, { exceedsInstaPayLimit, PAYMENT_METHODS } from './PaymentReceiptsCard'

const base = {
  dealId: 'd1', dealNumber: 'DZ-DEAL-1', status: 'Confirmed', total: 300000, currency: 'EGP',
  depositPercent: 30, expectedDeposit: 90000, expectedBalance: 210000,
  instaPayPerTransactionLimit: 70000, instaPayDailyLimit: 120000, maxReceiptSizeBytes: 5 * 1024 * 1024,
  nextReceiptKind: 'Deposit', canUploadReceipt: true, canReviewReceipt: false, receipts: [],
}
const pendingReceipt = {
  id: 'r1', kind: 'Deposit', status: 'Pending', amount: 90000, expectedAmount: 90000, currency: 'EGP',
  method: 'BankTransfer', transactionReference: 'TX-9', fileName: 'r.png', contentType: 'image/png',
  sizeBytes: 10, uploadedAtUtc: '2026-12-01T10:00:00Z', reviewedAtUtc: null, notReceivedReason: null,
}

const renderCard = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <PaymentReceiptsCard dealId="d1" />
    </QueryClientProvider>
  )

describe('exceedsInstaPayLimit', () => {
  it('is true only above the per-transaction limit (helper text, never a block)', () => {
    expect(exceedsInstaPayLimit(70000, 70000)).toBe(false)
    expect(exceedsInstaPayLimit(70000.01, 70000)).toBe(true)
    expect(exceedsInstaPayLimit('', 70000)).toBe(false)
  })
})

describe.each(['ar', 'en'])('PaymentReceiptsCard in %s', (lang) => {
  const tr = (k) => translations[lang][k]

  beforeEach(() => {
    cleanup()
    vi.clearAllMocks()
    useUIStore.setState({ language: lang })
  })

  it('buyer sees amounts from the PO, the upload form and the InstaPay hint above 70K', async () => {
    dealService.getPayments.mockResolvedValue(base)
    const { container } = renderCard()
    expect(await screen.findByText(tr('payments.upload.deposit'))).toBeInTheDocument()
    expect(screen.getByText(tr('payments.noHolding'))).toBeInTheDocument()
    expect(screen.getByRole('note').textContent.length).toBeGreaterThan(10) // 90,000 > 70,000
    expect(container.querySelector('[dir]').getAttribute('dir')).toBe(lang === 'ar' ? 'rtl' : 'ltr')
    for (const m of PAYMENT_METHODS) expect(tr(`payments.method.${m}`)).toBeTruthy()
  })

  it('shows the agreed payment plan as a sentence (deposit and when the balance is due)', async () => {
    dealService.getPayments.mockResolvedValue({ ...base, balanceDueDays: 14 })
    renderCard()
    const plan = await screen.findByTestId('payments-plan')
    expect(plan).toHaveTextContent(tr('payPlan.splitAfter').replace('{deposit}', '30').replace('{balance}', '70').replace('{days}', '14'))
  })

  it('no InstaPay hint when the amount is within the limit', async () => {
    dealService.getPayments.mockResolvedValue({ ...base, total: 100000, expectedDeposit: 30000, expectedBalance: 70000 })
    renderCard()
    await screen.findByText(tr('payments.upload.deposit'))
    expect(screen.queryByRole('note')).toBeNull()
  })

  it('blocks submit without a file, with a translated message', async () => {
    dealService.getPayments.mockResolvedValue(base)
    renderCard()
    fireEvent.click(await screen.findByText(tr('payments.action.upload')))
    expect(await screen.findByRole('alert')).toHaveTextContent(tr('receipt.fileRequired'))
    expect(dealService.uploadReceipt).not.toHaveBeenCalled()
  })

  it('supplier sees "received" / "not received" for a pending receipt and can confirm', async () => {
    dealService.getPayments.mockResolvedValue({ ...base, canUploadReceipt: false, canReviewReceipt: true, receipts: [pendingReceipt] })
    dealService.confirmReceipt.mockResolvedValue({})
    renderCard()
    expect(await screen.findByText(tr('payments.status.Pending'))).toBeInTheDocument()
    expect(screen.queryByText(tr('payments.upload.deposit'))).toBeNull()
    fireEvent.click(screen.getByText(tr('payments.action.confirmDeposit')))
    await waitFor(() => expect(dealService.confirmReceipt).toHaveBeenCalledWith('d1', 'r1'))
    expect(screen.getByText(tr('payments.action.notReceived'))).toBeInTheDocument()
  })

  it('every receipt error code has a translation', () => {
    for (const code of ['fileRequired', 'fileTooLarge', 'fileType', 'amountInvalid', 'methodInvalid', 'referenceInvalid',
      'reasonRequired', 'notAllowedNow', 'pendingExists', 'alreadyReviewed', 'balanceRequired']) {
      expect(tr(`receipt.${code}`)).toBeTruthy()
    }
  })
})
