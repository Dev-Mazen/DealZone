import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useUIStore } from '../../store/uiStore'
import { translations } from '../../hooks/useTranslation'

vi.mock('../../shared/api/services/dealService', () => ({
  adminDisputeService: { getAll: vi.fn(), get: vi.fn(), resolve: vi.fn() },
  dealService: { downloadDisputeEvidence: vi.fn() },
}))
vi.mock('../../hooks/useToast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }))

import { adminDisputeService } from '../../shared/api/services/dealService'
import AdminDisputesPage, { OUTCOMES, RETURN_TARGETS, FAVORS } from './AdminDisputesPage'

const dispute = {
  id: 'p1', dealId: 'd1', dealNumber: 'DEAL-1', openedByCompanyId: 'c1', openedByCompanyName: 'Buyer Co',
  category: 'QualityDefect', description: 'The GSM is lower than agreed.', status: 'UnderReview', openedAtUtc: '2026-12-01T10:00:00Z',
}

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AdminDisputesPage />
    </QueryClientProvider>
  )

describe.each(['ar', 'en'])('AdminDisputesPage in %s', (lang) => {
  const tr = (k) => translations[lang][k]

  beforeEach(() => {
    cleanup()
    vi.clearAllMocks()
    useUIStore.setState({ language: lang })
    adminDisputeService.getAll.mockResolvedValue({ items: [dispute] })
    adminDisputeService.get.mockResolvedValue({ ...dispute, responseNote: 'We delivered as agreed.', evidence: [] })
    adminDisputeService.resolve.mockResolvedValue({})
  })

  it('has a translation for every outcome, target status and favor', () => {
    for (const o of OUTCOMES) { expect(tr(`dispute.outcome.${o.key}`)).toBeTruthy(); expect(tr(`dispute.outcome.${o.key}.help`)).toBeTruthy() }
    for (const s of RETURN_TARGETS) expect(tr(`orderStatus.${s.key}`)).toBeTruthy()
    for (const f of FAVORS) expect(tr(`dispute.favor.${f.key}`)).toBeTruthy()
  })

  it('lists the dispute and shows both sides in the resolve dialog', async () => {
    const { container } = renderPage()
    expect(await screen.findByText(tr('dispute.category.QualityDefect'))).toBeInTheDocument()
    expect(container.querySelector('[dir]').getAttribute('dir')).toBe(lang === 'ar' ? 'rtl' : 'ltr')
    fireEvent.click(screen.getByRole('button', { name: tr('admin.disputes.resolve') }))
    expect(await screen.findByText('We delivered as agreed.')).toBeInTheDocument()
    expect(screen.getAllByText(tr('dispute.outcome.CancelDeal')).length).toBeGreaterThan(0)
  })

  it('sends "return to status" with the chosen status and side; notes are required', async () => {
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: tr('admin.disputes.resolve') }))
    const confirm = await screen.findByRole('button', { name: tr('dispute.confirmResolution') })
    expect(confirm).toBeDisabled()

    fireEvent.click(screen.getAllByRole('radio')[2]) // return to an earlier status
    fireEvent.change(screen.getByLabelText(tr('dispute.target')), { target: { value: '40' } })
    fireEvent.change(screen.getByLabelText(tr('dispute.favor')), { target: { value: '1' } })
    fireEvent.change(screen.getByLabelText(`${tr('dispute.notes')} *`), { target: { value: 'Goods were not shipped yet.' } })
    expect(confirm).not.toBeDisabled()
    fireEvent.click(confirm)
    await waitFor(() => expect(adminDisputeService.resolve).toHaveBeenCalledWith('p1', 3, 'Goods were not shipped yet.', { targetStatus: 40, favor: 1 }))
  })
})
