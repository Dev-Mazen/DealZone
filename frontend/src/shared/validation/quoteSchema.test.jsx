import { describe, it, expect } from 'vitest'
import { buildQuoteSchema, quoteTermsPayload, validityDaysFrom, validityEndOf } from './quoteSchema'
import { changedAltValues, quoteItemDefaults, quoteItemPayload } from './quoteItems'
import { translations } from '../../hooks/useTranslation'

const base = (over = {}) => ({
  deliveryLeadTimeDays: 7,
  validityDays: 14,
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

  it('deposit must be 0-100 when given (0 = all on delivery, 100 = all upfront)', () => {
    expect(issues(base({ depositPercent: '-1' }))).toContain('quote.deposit.invalid')
    expect(issues(base({ depositPercent: '101' }))).toContain('quote.deposit.invalid')
    expect(issues(base({ depositPercent: '1.234' }))).toContain('quote.deposit.invalid')
    for (const ok of ['0', 0, '25.5', 100]) expect(issues(base({ depositPercent: ok })), String(ok)).toEqual([])
  })

  it('the balance is due on delivery (0) or a whole number of days after it', () => {
    for (const ok of ['', 0, '0', 14, '365']) expect(issues(base({ balanceDueDays: ok })), String(ok)).toEqual([])
    for (const bad of [-1, '2.5', 366, 'abc']) expect(issues(base({ balanceDueDays: bad })), String(bad)).toContain('quote.balance.invalid')
    expect(issues(base({ paymentPreset: 'custom', depositPercent: '' }))).toContain('quote.deposit.invalid')
  })

  it('payload: structured plan, no balance timing when everything is upfront', () => {
    expect(quoteTermsPayload(base({ depositPercent: 0, balanceDueDays: 0 }))).toMatchObject({ depositPercent: 0, balanceDueDays: 0 })
    expect(quoteTermsPayload(base({ depositPercent: '30', balanceDueDays: '14' }))).toMatchObject({ depositPercent: 30, balanceDueDays: 14 })
    expect(quoteTermsPayload(base({ depositPercent: 100, balanceDueDays: 14 }))).toMatchObject({ depositPercent: 100, balanceDueDays: null })
    expect(quoteTermsPayload(base({ depositPercent: '', balanceDueDays: 14 }))).toMatchObject({ depositPercent: null, balanceDueDays: null })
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
    const keys = ['quote.price.required', 'quote.price.decimals', 'quote.leadTime.invalid', 'quote.validity.invalid', 'quote.qty.invalid', 'quote.qty.tooHigh', 'quote.alt.none', 'quote.changeSummary.required',
      'quote.deposit.invalid', 'quote.balance.invalid', 'quote.deliveryScope.required', 'quote.deliveryGovernorates.required', 'quote.deliveryCost.invalid',
      'negotiation.note.contact', 'negotiation.note.tooLong']
    for (const k of keys) {
      expect(translations.en[k], k).toBeTruthy()
      expect(translations.ar[k], k).toBeTruthy()
    }
  })

  it('validity is any whole number of days from 1 to 365', () => {
    expect(issues(base({ validityDays: 45 }))).toEqual([])
    for (const bad of ['', 0, 2.5, 366, 'abc']) expect(issues(base({ validityDays: bad })), String(bad)).toContain('quote.validity.invalid')
    expect(issues(base({ deliveryLeadTimeDays: 45 }))).toEqual([])
    expect(issues(base({ deliveryLeadTimeDays: 0 }))).toContain('quote.leadTime.invalid')
  })

  it('validity end is the last moment of the chosen day, and refills when revising', () => {
    const from = new Date(2027, 0, 10, 9, 30)
    const end = validityEndOf(14, from)
    expect([end.getFullYear(), end.getMonth(), end.getDate(), end.getHours()]).toEqual([2027, 0, 24, 23])
    expect(validityDaysFrom('2027-01-24', from)).toBe(14)
    expect(validityDaysFrom(end.toISOString(), from)).toBe(14)
    expect(validityDaysFrom('2026-01-01', from)).toBe(1)
  })

  describe('lines: partial quantity and alternatives', () => {
    const line = (over = {}) => ({ rfqItemId: 'a', unitPrice: '10', offeredQuantity: 4, requestedQuantity: 10, notes: '', ...over })
    it('accepts any quantity from above 0 up to the requested one', () => {
      expect(issues(base({ items: [line()] }))).toEqual([])
      expect(issues(base({ items: [line({ offeredQuantity: '10' })] }))).toEqual([])
      expect(issues(base({ items: [line({ offeredQuantity: 11 })] }))).toContain('quote.qty.tooHigh')
      expect(issues(base({ items: [line({ offeredQuantity: 0 })] }))).toContain('quote.qty.invalid')
      expect(issues(base({ items: [line({ offeredQuantity: '' })] }))).toContain('quote.qty.invalid')
    })

    it('an alternative needs at least one value that really differs from the buyer\'s', () => {
      const buyerValues = { gsm: '150', colour: 'white' }
      const alt = (altValues) => base({ items: [line({ isAlternative: true, buyerValues, altValues })] })
      expect(issues(alt({ gsm: '150', colour: 'white' }))).toContain('quote.alt.none')
      expect(issues(alt({ gsm: '', colour: 'unsure' }))).toContain('quote.alt.none')
      expect(issues(alt({ gsm: '160', colour: 'white' }))).toEqual([])
      // switched off: the values are ignored
      expect(issues(base({ items: [line({ isAlternative: false, buyerValues, altValues: { gsm: '150' } })] }))).toEqual([])
    })

    it('payload sends only the changed values, and only when the alternative is on', () => {
      const rfqItem = { id: 'a', quantity: 10, specValues: { gsm: '150', colour: 'white' } }
      const d = quoteItemDefaults(rfqItem)
      expect(d).toMatchObject({ offeredQuantity: 10, requestedQuantity: 10, isAlternative: false, altValues: { gsm: '150', colour: 'white' } })
      expect(quoteItemPayload({ ...d, unitPrice: '12' })).toEqual({ rfqItemId: 'a', unitPrice: 12, offeredQuantity: 10, notes: undefined })
      expect(quoteItemPayload({ ...d, unitPrice: '12', offeredQuantity: '6', isAlternative: true, altValues: { gsm: ' 160 ', colour: 'white' } }))
        .toEqual({ rfqItemId: 'a', unitPrice: 12, offeredQuantity: 6, notes: undefined, isAlternative: true, alternativeSpecValues: { gsm: '160' } })
      expect(changedAltValues({ gsm: '150' }, { gsm: '150' })).toEqual({})
    })

    it('revising starts from the earlier alternative', () => {
      const d = quoteItemDefaults({ id: 'a', quantity: 10, specValues: { gsm: '150' } }, { unitPrice: 9, offeredQuantity: 6, isAlternative: true, alternativeSpecValues: { gsm: '170' } })
      expect(d).toMatchObject({ unitPrice: 9, offeredQuantity: 6, isAlternative: true, altValues: { gsm: '170' } })
    })
  })
})
