import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useUIStore } from '../../store/uiStore'
import { translations } from '../../hooks/useTranslation'

vi.mock('../../shared/api/services/dealService', () => ({
  dealService: {
    getDispute: vi.fn(),
    respondToDispute: vi.fn(),
    addDisputeEvidence: vi.fn(),
    downloadDisputeEvidence: vi.fn(),
  },
}))
vi.mock('../../hooks/useToast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }))

import { dealService } from '../../shared/api/services/dealService'
import DisputeCard from './DisputeCard'

const summary = {
  id: 'p1', category: 'QualityDefect', description: 'The GSM is lower than agreed.', status: 'Open',
  openedByCompanyName: 'Buyer Co', openedAtUtc: '2026-12-01T10:00:00Z', resolutionNotes: null,
}
const detail = { ...summary, responseNote: null, evidence: [], canRespond: false, canAddEvidence: false }

const renderCard = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <DisputeCard dealId="d1" dispute={summary} />
    </QueryClientProvider>
  )

describe.each(['ar', 'en'])('DisputeCard in %s', (lang) => {
  const tr = (k) => translations[lang][k]

  beforeEach(() => {
    cleanup()
    vi.clearAllMocks()
    useUIStore.setState({ language: lang })
  })

  it('shows the category, status, both sides and the right direction', async () => {
    dealService.getDispute.mockResolvedValue({
      ...detail, status: 'UnderReview', responseNote: 'We delivered what was agreed.',
      evidence: [{ id: 'e1', fileName: 'photo.png', note: 'close-up', isMine: true, uploadedByCompanyId: 'c1' },
        { id: 'e2', fileName: 'po.pdf', note: null, isMine: false, uploadedByCompanyId: 'c2' }],
    })
    const { container } = renderCard()
    expect(await screen.findByText('We delivered what was agreed.')).toBeInTheDocument()
    expect(screen.getByText(tr('dispute.category.QualityDefect'))).toBeInTheDocument()
    expect(screen.getByText(tr('dispute.status.UnderReview'))).toBeInTheDocument()
    expect(screen.getByText('photo.png')).toBeInTheDocument()
    expect(screen.getByText(tr('dispute.evidence.mine'))).toBeInTheDocument()
    expect(screen.getByText(tr('dispute.evidence.theirs'))).toBeInTheDocument()
    expect(container.querySelector('[dir]').getAttribute('dir')).toBe(lang === 'ar' ? 'rtl' : 'ltr')
    expect(screen.queryByRole('form')).toBeNull()
  })

  it('an outsider-of-the-reply (opener) gets only the evidence form; the other party gets the reply form too', async () => {
    dealService.getDispute.mockResolvedValue({ ...detail, canAddEvidence: true })
    renderCard()
    expect(await screen.findByLabelText(tr('dispute.evidence.file'))).toBeInTheDocument()
    expect(screen.queryByLabelText(tr('dispute.reply.title'))).toBeNull()
    expect(screen.getByText(tr('dispute.noReplyYet'))).toBeInTheDocument()

    cleanup()
    dealService.getDispute.mockResolvedValue({ ...detail, canAddEvidence: true, canRespond: true })
    renderCard()
    expect(await screen.findByLabelText(tr('dispute.reply.title'))).toBeInTheDocument()
  })

  it('the reply button waits for 10 characters, then sends the trimmed text', async () => {
    dealService.getDispute.mockResolvedValue({ ...detail, canRespond: true })
    dealService.respondToDispute.mockResolvedValue({})
    renderCard()
    const box = await screen.findByLabelText(tr('dispute.reply.title'))
    const send = screen.getByRole('button', { name: tr('dispute.reply.submit') })
    fireEvent.change(box, { target: { value: 'short' } })
    expect(send).toBeDisabled()
    fireEvent.change(box, { target: { value: '  The goods match the spec.  ' } })
    expect(send).not.toBeDisabled()
    fireEvent.click(send)
    await waitFor(() => expect(dealService.respondToDispute).toHaveBeenCalledWith('d1', 'p1', 'The goods match the spec.'))
  })

  it('rejects a wrong file type before calling the API, accepts a PNG', async () => {
    dealService.getDispute.mockResolvedValue({ ...detail, canAddEvidence: true })
    dealService.addDisputeEvidence.mockResolvedValue({})
    renderCard()
    const input = await screen.findByLabelText(tr('dispute.evidence.file'))
    const upload = screen.getByRole('button', { name: tr('dispute.evidence.upload') })

    fireEvent.change(input, { target: { files: [new File(['x'], 'notes.txt', { type: 'text/plain' })] } })
    fireEvent.click(upload)
    expect(await screen.findByRole('alert')).toHaveTextContent(tr('receipt.fileType'))
    expect(dealService.addDisputeEvidence).not.toHaveBeenCalled()

    const png = new File(['x'], 'proof.png', { type: 'image/png' })
    fireEvent.change(input, { target: { files: [png] } })
    fireEvent.click(upload)
    await waitFor(() => expect(dealService.addDisputeEvidence).toHaveBeenCalledWith('d1', 'p1', { note: '', file: png }))
  })
})
