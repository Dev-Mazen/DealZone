import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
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

  it('shows invoices with their source', () => {
    show(offer({}, { issuesInvoices: false, issuesInvoicesSource: 'FieldVisit' }))
    expect(screen.getByText(tr('profile.facts.withSource').replace('{value}', tr('profile.facts.no')).replace('{source}', tr('profile.facts.source.FieldVisit')))).toBeInTheDocument()
  })

  it('shows the comparison fields and the default deposit, with no warning when it delivers to the buyer', () => {
    show(offer())
    expect(screen.getByText('Nile Textiles')).toBeInTheDocument()
    for (const k of ['quote.compare.total', 'quote.compare.verification', 'quote.compare.rating', 'quote.compare.completedDeals',
      'quote.compare.moq', 'payPlan.title', 'quote.summary.deliversTo', 'quote.summary.deliveryCost'])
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

  it('marks an offer with an alternative or a partial quantity, and lists the changed values', () => {
    const o = offer()
    o.items = [
      { id: 'i1', rfqItemId: 'r1', rfqItemMaterialName: 'Poplin', offeredQuantity: 6, requestedQuantity: 10, unitPrice: 10, totalPrice: 60, isAlternative: true,
        alternativeSpecValues: { gsm: '160' }, alternativeSpecDisplay: [{ key: 'gsm', labelEn: 'Weight (GSM)', labelAr: 'الوزن (جم/م٢)', value: '160' }] },
      { id: 'i2', rfqItemId: 'r2', rfqItemMaterialName: 'Linen', offeredQuantity: 5, requestedQuantity: 5, unitPrice: 8, totalPrice: 40, isAlternative: false },
    ]
    show(o)
    expect(screen.getByTestId('alt-badge')).toHaveTextContent(tr('quote.compare.hasAlternative'))
    expect(screen.getByTestId('partial-badge')).toHaveTextContent(tr('quote.compare.partial'))
    fireEvent.click(screen.getByRole('button', { name: new RegExp(tr('quote.compare.showItems').replace('{count}', '2')) }))
    expect(screen.getByText(tr('quote.compare.alternative'))).toBeInTheDocument()
    expect(screen.getByText(tr('quote.compare.partialOf').replace('{offered}', '6').replace('{requested}', '10'))).toBeInTheDocument()
    expect(screen.getByTestId('alt-values')).toHaveTextContent(lang === 'ar' ? 'الوزن (جم/م٢)' : 'Weight (GSM)')
    expect(screen.getByTestId('alt-values')).toHaveTextContent('160')
  })

  it('shows no alternative or partial marks for a plain full-quantity offer', () => {
    const o = offer()
    o.items = [{ id: 'i2', rfqItemId: 'r2', rfqItemMaterialName: 'Linen', offeredQuantity: 5, requestedQuantity: 5, unitPrice: 8, totalPrice: 40, isAlternative: false }]
    show(o)
    expect(screen.queryByTestId('offer-flags')).toBeNull()
  })

  it('shows the structured payment plan, and the free text only as a note', () => {
    const o = offer({ depositPercent: 30, effectiveDepositPercent: 30, balanceDueDays: 14 })
    o.paymentTerms = 'InstaPay'
    show(o)
    expect(screen.getByText(tr('payPlan.splitAfter').replace('{deposit}', '30').replace('{balance}', '70').replace('{days}', '14'))).toBeInTheDocument()
    expect(screen.getByText(new RegExp(tr('quote.paymentNote.shown')))).toBeInTheDocument()
    expect(screen.getByText('InstaPay')).toBeInTheDocument()
  })

  it.each([
    [0, null, 'payPlan.allOnDelivery'],
    [100, null, 'payPlan.allUpfront'],
  ])('plan with deposit %s reads «%s»', (deposit, days, key) => {
    show(offer({ depositPercent: deposit, effectiveDepositPercent: deposit, balanceDueDays: days }))
    expect(screen.getByText(tr(key))).toBeInTheDocument()
  })
})
