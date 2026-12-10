import { describe, it, expect, beforeEach } from 'vitest'
import { translations } from '../../../hooks/useTranslation'
import {
  initialState, newItem, validate, buildPayload, autoTitle, writeDraft, readDraft, clearDraft, isPristine, DRAFT_KEY, UNSURE,
} from './rfqWizard'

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
