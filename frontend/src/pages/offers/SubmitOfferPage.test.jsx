import { Profiler } from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route, Link } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { rfqService } from '../../shared/api/services/rfqService'
import { offerService } from '../../shared/api/services/offerService'
import { catalogService } from '../../shared/api/services/catalogService'
import SubmitOfferPage from './SubmitOfferPage'

const permission = vi.hoisted(() => ({ canSubmitOffers: true }))
vi.mock('../../hooks/usePermissions', () => ({ usePermissions: () => permission }))
vi.mock('../../hooks/useTranslation', () => ({ useTranslation: () => ({ language: 'en' }) }))
vi.mock('../../hooks/useToast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }))
vi.mock('../../shared/api/services/rfqService', () => ({ rfqService: { get: vi.fn() } }))
vi.mock('../../shared/api/services/offerService', () => ({ offerService: { create: vi.fn() } }))
vi.mock('../../shared/api/services/catalogService', () => ({ catalogService: { getUnits: vi.fn(async () => []) } }))

const rfq = {
  id: 'rfq-1', status: 'Published', rfqNumber: 'RFQ-1', deliveryGovernorate: 'Cairo',
  items: [
    { id: 'line-1', materialNameEn: 'Steel', quantity: 5, targetPricePerUnit: 20 },
    { id: 'line-2', materialNameEn: 'Copper', quantity: 3 },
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

beforeEach(() => {
  vi.clearAllMocks()
  permission.canSubmitOffers = true
  rfqService.get.mockResolvedValue(rfq)
  offerService.create.mockResolvedValue({ id: 'offer-1' })
  catalogService.getUnits.mockResolvedValue([])
})

it('renders every pricing row in the first form commit after loading', async () => {
  let resolveRfq
  rfqService.get.mockReturnValue(new Promise(resolve => { resolveRfq = resolve }))
  const committedRowCounts = []
  mount(() => {
    if (document.querySelector('form')) committedRowCounts.push(prices().length)
  })
  expect(document.querySelector('form')).toBeNull()
  await act(async () => resolveRfq(rfq))
  await screen.findByRole('heading', { name: 'Your Pricing' })
  expect(committedRowCounts.length).toBeGreaterThan(0)
  expect(committedRowCounts.every(count => count === 2)).toBe(true)
  expect(prices()[0]).toHaveValue(20)
})

it('keeps entered prices and terms when the same RFQ refreshes', async () => {
  const client = mount()
  await screen.findByRole('heading', { name: 'Your Pricing' })
  fireEvent.change(prices()[0], { target: { value: '75' } })
  fireEvent.change(screen.getByLabelText(/Payment Terms/), { target: { value: 'Net 30' } })
  await act(async () => client.setQueryData(['rfq', 'rfq-1'], { ...rfq, deliveryGovernorate: 'Giza' }))
  await screen.findByText(/Giza/)
  expect(prices()[0]).toHaveValue(75)
  expect(screen.getByLabelText(/Payment Terms/)).toHaveValue('Net 30')
})

it('waits for unit labels before mounting the form', async () => {
  let resolveUnits
  catalogService.getUnits.mockReturnValue(new Promise(resolve => { resolveUnits = resolve }))
  const client = mount()
  await waitFor(() => expect(client.getQueryData(['rfq', 'rfq-1'])).toEqual(rfq))
  expect(document.querySelector('form')).toBeNull()
  await act(async () => resolveUnits([]))
  await screen.findByRole('heading', { name: 'Your Pricing' })
  expect(prices()).toHaveLength(2)
})

it('initializes a fresh form when navigating to another RFQ', async () => {
  rfqService.get.mockImplementation(async id => id === 'rfq-1' ? rfq : {
    ...rfq, id, items: [{ id: 'line-3', materialNameEn: 'Aluminium', quantity: 9, targetPricePerUnit: 40 }],
  })
  mount()
  await screen.findByRole('heading', { name: 'Your Pricing' })
  fireEvent.change(prices()[0], { target: { value: '75' } })
  fireEvent.click(screen.getByRole('link', { name: 'Next RFQ' }))
  await waitFor(() => expect(prices()).toHaveLength(1))
  expect(prices()[0]).toHaveValue(40)
})

it('submits the existing complete offer payload and opens the RFQ detail', async () => {
  mount()
  await screen.findByRole('heading', { name: 'Your Pricing' })
  fireEvent.change(prices()[1], { target: { value: '30' } })
  fireEvent.change(screen.getByLabelText(/Payment Terms/), { target: { value: 'Net 30' } })
  fireEvent.change(screen.getByLabelText(/Offer Valid Until/), { target: { value: '2099-01-01' } })
  fireEvent.click(screen.getByRole('button', { name: 'Submit Offer' }))
  await screen.findByText('RFQ detail')
  expect(offerService.create).toHaveBeenCalledExactlyOnceWith('rfq-1', {
    deliveryLeadTimeDays: 7, shippingIncluded: false, paymentTerms: 'Net 30',
    validityDateUtc: '2099-01-01T00:00:00.000Z', notes: undefined,
    items: [
      { rfqItemId: 'line-1', unitPrice: 20, offeredQuantity: 5, notes: undefined },
      { rfqItemId: 'line-2', unitPrice: 30, offeredQuantity: 3, notes: undefined },
    ],
  })
})

describe('offer guards', () => {
  it.each(['permission', 'status'])('does not mount a form when blocked by %s', async gate => {
    permission.canSubmitOffers = gate !== 'permission'
    if (gate === 'status') rfqService.get.mockResolvedValue({ ...rfq, status: 'Closed' })
    mount()
    await screen.findByText(gate === 'permission' ? /don't have permission/ : /not accepting offers/)
    expect(document.querySelector('form')).toBeNull()
    expect(offerService.create).not.toHaveBeenCalled()
  })
})
