import { describe, it, expect } from 'vitest'
import { buildQuoteSchema, quoteTermsPayload } from './quoteSchema'
import { translations } from '../../hooks/useTranslation'

const base = (over = {}) => ({
  deliveryLeadTimeDays: 7,
  validityDateUtc: '2027-01-01',
  paymentTerms: '',
  notes: '',
  depositPercent: '',
  deliveryScope: 'AllEgypt',
  deliveryGovernorateCodes: [],
  deliveryCost: '150.5',
  items: [{ rfqItemId: 'a', unitPrice: '12.75', offeredQuantity: 10, notes: '' }],
  ...over,
})
const issues = (data, opts) => {
  const r = buildQuoteSchema(opts).safeParse(data)
  return r.success ? [] : r.error.issues.map((i) => i.message)
}

describe('quote schema (item 13)', () => {
  it('accepts a decimal price with up to 2 places and a blank deposit (platform default)', () => {
    expect(issues(base())).toEqual([])
  })

  it('rejects a price with 3 decimals or zero', () => {
    expect(issues(base({ items: [{ rfqItemId: 'a', unitPrice: '1.234', offeredQuantity: 1 }] }))).toContain('quote.price.decimals')
    expect(issues(base({ items: [{ rfqItemId: 'a', unitPrice: '0', offeredQuantity: 1 }] }))).toContain('quote.price.required')
  })

  it('deposit must be 1-100 when given', () => {
    expect(issues(base({ depositPercent: '0' }))).toContain('quote.deposit.invalid')
    expect(issues(base({ depositPercent: '101' }))).toContain('quote.deposit.invalid')
    expect(issues(base({ depositPercent: '25.5' }))).toEqual([])
  })

  it('needs a scope, governorates for selected scope, and a cost unless pickup', () => {
    expect(issues(base({ deliveryScope: '' }))).toContain('quote.deliveryScope.required')
    expect(issues(base({ deliveryScope: 'SelectedGovernorates' }))).toContain('quote.deliveryGovernorates.required')
    expect(issues(base({ deliveryCost: '' }))).toContain('quote.deliveryCost.invalid')
    expect(issues(base({ deliveryScope: 'WarehousePickup', deliveryCost: '' }))).toEqual([])
  })

  it('blocks contact details in notes, and asks for a change summary on revise', () => {
    expect(issues(base({ notes: 'call me 01012345678' }))).toContain('negotiation.note.contact')
    expect(issues(base({ changeSummary: '' }), { revise: true })).toContain('quote.changeSummary.required')
  })

  it('payload: pickup forces cost 0, blank deposit is null, governorates only for selected scope', () => {
    expect(quoteTermsPayload(base({ deliveryScope: 'WarehousePickup', deliveryCost: '99' }))).toMatchObject({
      deliveryCost: 0, depositPercent: null, deliveryGovernorateCodes: [], shippingIncluded: false,
    })
    expect(
      quoteTermsPayload(base({ deliveryScope: 'SelectedGovernorates', deliveryGovernorateCodes: ['CAI'], deliveryCost: '0', depositPercent: '40' }))
    ).toMatchObject({ deliveryCost: 0, depositPercent: 40, deliveryGovernorateCodes: ['CAI'], shippingIncluded: true })
  })

  it('every message key the schema can return exists in Arabic and English', () => {
    const keys = ['quote.price.required', 'quote.price.decimals', 'quote.leadTime.invalid', 'quote.validity.required', 'quote.changeSummary.required',
      'quote.deposit.invalid', 'quote.deliveryScope.required', 'quote.deliveryGovernorates.required', 'quote.deliveryCost.invalid',
      'negotiation.note.contact', 'negotiation.note.tooLong']
    for (const k of keys) {
      expect(translations.en[k], k).toBeTruthy()
      expect(translations.ar[k], k).toBeTruthy()
    }
  })
})
