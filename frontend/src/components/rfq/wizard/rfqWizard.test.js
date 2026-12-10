import { describe, it, expect, beforeEach } from 'vitest'
import { translations } from '../../../hooks/useTranslation'
import {
  initialState, newItem, validate, buildPayload, autoTitle, writeDraft, readDraft, clearDraft, isPristine, DRAFT_KEY, UNSURE,
  closingDaysOf, daysKey, addDays, toDateInput, MAX_CLOSING_DAYS,
} from './rfqWizard'
import { describeSubmitError, fieldForProperty } from './rfqServerError'

const template = {
  fields: [
    { key: 'fabricType', type: 'select', required: true, labelEn: 'Fabric type', labelAr: 'نوع القماش', options: [{ value: 'woven', labelEn: 'Woven', labelAr: 'منسوج' }] },
    { key: 'gsm', type: 'number', required: false, labelEn: 'GSM', labelAr: 'جم' },
    { key: 'quantityUnit', type: 'unit', required: true, labelEn: 'Unit', labelAr: 'وحدة', options: [{ value: 'meter', labelEn: 'Metre', labelAr: 'متر' }] },
  ],
}
const filled = () => ({
  ...initialState(), sectorId: 's', governorate: 'Cairo',
  items: [{ ...newItem(), values: { fabricType: 'woven' }, quantity: '100' }],
})

describe.each(['en', 'ar'])('rfqWizard logic (%s)', (lang) => {
  const isAr = lang === 'ar'
  const t = (k, p = {}) => Object.entries(p).reduce((s, [a, v]) => s.replace(`{${a}}`, v), translations[lang][k])

  it('requires only the sector, fabric type, quantity, governorate and a title', () => {
    const errs = validate({ ...filled(), title: 'Woven 100 m' }, template, false)
    expect(errs).toEqual([])
    const missing = validate({ ...initialState(), title: '' }, template, false).map((e) => e.id)
    expect(missing).toEqual(expect.arrayContaining(['sector', 'governorate', 'title']))
  })

  it('does not require GSM, width, colour or material (Not sure is a value)', () => {
    const s = { ...filled(), title: 'ok title' }
    s.items[0].values.gsm = UNSURE
    expect(validate(s, template, false)).toEqual([])
  })

  it('rejects a needed-by date before the quotes deadline', () => {
    const s = { ...filled(), title: 'ok title', neededBy: '2000-01-01' }
    expect(validate(s, template, false).map((e) => e.id)).toContain('neededBy')
  })

  it('makes a readable title from fabric type, GSM and quantity', () => {
    const s = filled()
    s.items[0].values.gsm = '180'
    const title = autoTitle(s, template, false, isAr, t)
    expect(title).toContain(isAr ? 'منسوج' : 'Woven')
    expect(title).toContain('180')
    expect(title).toContain('100')
  })

  it('payload has no address, price or budget and keeps Other text as typed', () => {
    const s = { ...filled(), title: 'My title' }
    s.items[0].values.fabricType = 'Jacquard'
    s.items[0].otherOn = { fabricType: true }
    const p = buildPayload(s, { template, closed: false, isAr, t, units: [{ id: 'u', code: 'm' }], sectorCategoryId: 's' })
    expect(p.items[0]).toMatchObject({ materialName: 'Jacquard', unitOfMeasureId: 'u', specValues: { fabricType: 'Jacquard', quantityUnit: 'meter' } })
    expect(Object.keys(p)).not.toEqual(expect.arrayContaining(['deliveryAddress', 'targetBudget']))
    expect(p.publishImmediately).toBe(true)
  })
})

describe('draft storage', () => {
  beforeEach(() => localStorage.clear())
  it('saves, reads and clears; a pristine form leaves no draft; old drafts expire', () => {
    expect(isPristine(initialState())).toBe(true)
    writeDraft(initialState())
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull()
    writeDraft({ ...initialState(), sectorId: 'x' })
    expect(readDraft().sectorId).toBe('x')
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ savedAt: Date.now() - 30 * 24 * 3600 * 1000, state: { sectorId: 'old' } }))
    expect(readDraft()).toBeNull()
    clearDraft()
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull()
  })
})


describe.each(['en', 'ar'])('durations and server errors (%s)', (lang) => {
  const isAr = lang === 'ar'
  const t = (k, p = {}) => Object.entries(p).reduce((s, [a, v]) => s.replace(`{${a}}`, v), translations[lang][k])

  it('any whole number of days is valid, chips are only shortcuts', () => {
    expect([1, 3, 10, 45, MAX_CLOSING_DAYS, '12'].map(closingDaysOf)).toEqual([1, 3, 10, 45, MAX_CLOSING_DAYS, 12])
    expect(['', 0, -2, 1.5, MAX_CLOSING_DAYS + 1, 'abc', null].map(closingDaysOf)).toEqual([null, null, null, null, null, null, null])
    const bad = validate({ ...filled(), title: 'Woven 100 m', closingDays: '' }, template, false)
    expect(bad.map((e) => e.id)).toContain('closingDays')
    const ok = validate({ ...filled(), title: 'Woven 100 m', closingDays: '10' }, template, false)
    expect(ok).toEqual([])
    const payload = buildPayload({ ...filled(), title: 'T title', closingDays: '10' }, { template, closed: false, isAr, t, units: [], sectorCategoryId: 's' })
    expect(Math.round((new Date(payload.closingDateUtc) - Date.now()) / 86400000)).toBe(10)
  })

  it('needed-by on the closing day itself is sent as the end of that day, never before the closing time', () => {
    const day = toDateInput(addDays(7))
    const payload = buildPayload({ ...filled(), title: 'T title', closingDays: 7, neededBy: day }, { template, closed: false, isAr, t, units: [], sectorCategoryId: 's' })
    expect(new Date(payload.requiredDeliveryDateUtc) >= new Date(payload.closingDateUtc)).toBe(true)
    expect(validate({ ...filled(), title: 'T title', closingDays: 7, neededBy: toDateInput(addDays(2)) }, template, false).map((e) => e.id)).toContain('neededBy')
  })

  it('counts days with the right plural form in the page language', () => {
    const label = (n) => t(daysKey(n, isAr), { n })
    if (isAr) {
      expect([1, 2, 3, 7, 10, 11, 14, 30].map(label)).toEqual(['يوم واحد', 'يومين', '3 أيام', '7 أيام', '10 أيام', '11 يوم', '14 يوم', '30 يوم'])
    } else {
      expect([1, 2, 7].map(label)).toEqual(['1 day', '2 days', '7 days'])
    }
  })

  const ctx = { t, codeText: (c) => (translations[lang][c] ? t(c) : null), fieldLabel: (k) => `[${k}]`, firstSpecKey: 'fabricType' }
  const apiError = (status, body = {}) => Object.assign(new Error('raw english'), {
    status, problem: { status, ...body }, validationErrors: body.errors || null, errorCodes: body.errorCodes || null, code: body.code || null,
  })

  it('maps the server field names to the wizard fields and uses our own wording (never the English text)', () => {
    const issue = describeSubmitError(apiError(400, {
      errors: {
        DeliveryGovernorate: ['Choose a governorate from the list.'], 'Items[1].Quantity': ['Quantity must be greater than zero.'],
        ClosingDateUtc: ['Closing date must be in the future.'], RequiredDeliveryDateUtc: ['x'], 'SpecValues.gsm': ["'GSM' must be a positive number."],
      },
      errorCodes: { DeliveryGovernorate: ['governorate.invalid'], 'SpecValues.gsm': ['rfq.spec.invalid'] },
    }), ctx)
    expect(issue.kind).toBe('validation')
    const byId = Object.fromEntries(issue.fields.map((f) => [f.id, f]))
    expect(byId.governorate).toMatchObject({ step: 1, text: t('governorate.invalid') })
    expect(byId['item1.quantity']).toMatchObject({ step: 1, text: t('wiz.err.qty') })
    expect(byId.closingDays).toMatchObject({ step: 1, text: t('wiz.srv.closing') })
    expect(byId.neededBy).toMatchObject({ step: 1, text: t('wiz.err.neededBy') })
    expect(byId['item0.gsm']).toMatchObject({ step: 0, text: t('rfq.spec.invalid') })
    expect(issue.message).toBe(t('wiz.srv.fields', { reason: issue.fields[0].text }))
    expect(JSON.stringify(issue)).not.toMatch(/must be|Choose a governorate/)
  })

  it('a missing name or category points at the first field of the template', () => {
    expect(fieldForProperty('Items[0].MaterialName', { firstSpecKey: 'fabricType' })).toMatchObject({ id: 'item0.fabricType', step: 0 })
    expect(fieldForProperty('Items[0].CategoryId')).toMatchObject({ id: 'sector', step: 0 })
    expect(fieldForProperty('Whatever')).toBeNull()
  })

  it('network, server and unknown failures each get a plain translated message', () => {
    expect(describeSubmitError(apiError(0), ctx)).toMatchObject({ kind: 'network', message: t('wiz.srv.network') })
    expect(describeSubmitError(Object.assign(new Error('x'), { status: undefined }), ctx).kind).toBe('network')
    expect(describeSubmitError(apiError(503), ctx)).toMatchObject({ kind: 'server', message: t('wiz.srv.server') })
    expect(describeSubmitError(apiError(400, { errors: { Weird: ['x'] } }), ctx)).toMatchObject({ kind: 'other', message: t('wiz.srv.generic') })
    expect(describeSubmitError(apiError(400, { code: 'rfq.target.notVerified' }), ctx).kind).toBe('other')
  })
})
