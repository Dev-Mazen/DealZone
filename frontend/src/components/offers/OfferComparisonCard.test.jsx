import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { useUIStore } from '../../store/uiStore'
import { translations } from '../../hooks/useTranslation'
import OfferComparisonCard from './OfferComparisonCard'

vi.mock('../../hooks/useGovernorates', () => ({ useGovernorates: () => ({ options: [], label: (v) => v }) }))

const offer = (terms, supplier = {}) => ({
  id: 'o1', offerNumber: 'OFF-1', supplierCompanyId: 's1', supplierCompanyName: 'Nile Textiles', supplierCity: 'Mahalla', supplierGovernorate: 'Gharbia',
  revisionNumber: 1, status: 'Submitted', totalAmount: 1000, deliveryLeadTimeDays: 5, validityDateUtc: '2027-01-01', submittedAtUtc: '2026-12-01T10:00:00Z',
  paymentTerms: '', items: [], notes: null,
  terms: {
    depositPercent: null, effectiveDepositPercent: 30, deliveryScope: 'AllEgypt', deliveryGovernorates: [], deliveryCost: 200,
    itemsTotal: 1000, grandTotal: 1200, deliversToBuyer: true, ...terms,
  },
  supplier: {
    governorate: 'Gharbia', city: 'Mahalla', isVerified: true, verificationLevel: null, averageRating: 4.5, reviewCount: 2,
    completedDeals: 3, minOrderQuantity: null, issuesInvoices: null, yearsActive: null, ...supplier,
  },
})
const show = (o) =>
  render(
    <MemoryRouter>
      <OfferComparisonCard offer={o} canAccept onAccept={() => {}} onReject={() => {}} />
    </MemoryRouter>
  )

describe.each(['ar', 'en'])('OfferComparisonCard in %s', (lang) => {
  const tr = (k) => translations[lang][k]
  beforeEach(() => {
    cleanup()
    useUIStore.setState({ language: lang })
  })

  it('shows the comparison fields and the default deposit, with no warning when it delivers to the buyer', () => {
    show(offer())
    expect(screen.getByText('Nile Textiles')).toBeInTheDocument()
    for (const k of ['quote.compare.total', 'quote.compare.verification', 'quote.compare.rating', 'quote.compare.completedDeals',
      'quote.compare.moq', 'quote.summary.deposit', 'quote.summary.deliversTo', 'quote.summary.deliveryCost'])
      expect(screen.getByText(tr(k))).toBeInTheDocument()
    expect(screen.getByText(tr('quote.summary.depositDefault').replace('{value}', '30'))).toBeInTheDocument()
    expect(screen.getByText(tr('quote.deliveryScope.AllEgypt'))).toBeInTheDocument()
    expect(screen.getByText(tr('quote.compare.verified'))).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('warns clearly when the quote does not deliver to the buyer governorate', () => {
    show(offer({ deliveryScope: 'SelectedGovernorates', deliveryGovernorates: [{ code: 'ALX', nameAr: 'الإسكندرية', nameEn: 'Alexandria' }], deliversToBuyer: false }))
    expect(screen.getByRole('alert')).toHaveTextContent(tr('quote.warn.buyerNotCovered'))
    expect(screen.getByText(lang === 'ar' ? 'الإسكندرية' : 'Alexandria')).toBeInTheDocument()
  })

  it('warns that a pickup-only quote does not deliver', () => {
    show(offer({ deliveryScope: 'WarehousePickup', deliveryCost: 0, grandTotal: 1000, deliversToBuyer: false }))
    expect(screen.getByRole('alert')).toHaveTextContent(tr('quote.warn.buyerPickup'))
    expect(screen.getByText(tr('quote.summary.noDeliveryCost'))).toBeInTheDocument()
  })

  it('older quotes without delivery terms show "not stated" and no warning', () => {
    show(offer({ deliveryScope: null, deliveryCost: null, grandTotal: 1000, deliversToBuyer: null }, { isVerified: false, reviewCount: 0 }))
    expect(screen.getByText(tr('quote.summary.scopeUnknown'))).toBeInTheDocument()
    expect(screen.getByText(tr('quote.compare.notVerified'))).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
