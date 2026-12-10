import { describe, it, expect } from 'vitest'
import { translations } from '../hooks/useTranslation'
import { paymentPlanText, presetOf, PAYMENT_PRESETS } from './paymentPlan'

describe.each(['en', 'ar'])('payment plan text in %s', (lang) => {
  const t = (key, args = {}) => Object.entries(args).reduce((s, [k, v]) => s.replace(`{${k}}`, v), translations[lang][key])
  const text = (deposit, days) => paymentPlanText({ depositPercent: deposit, balanceDueDays: days }, t, lang)

  it('reads each plan in the reader language, no raw keys', () => {
    expect(text(0, 0)).toBe(translations[lang]['payPlan.allOnDelivery'])
    expect(text(0, 10)).toBe(t('payPlan.allAfterDelivery', { days: '10' }))
    expect(text(100, null)).toBe(translations[lang]['payPlan.allUpfront'])
    expect(text(30, 0)).toBe(t('payPlan.split', { deposit: '30', balance: '70' }))
    expect(text(30, null)).toBe(t('payPlan.split', { deposit: '30', balance: '70' }))
    expect(text(50, 7)).toBe(t('payPlan.splitAfter', { deposit: '50', balance: '50', days: '7' }))
    expect(text(12.5, 0)).toBe(t('payPlan.split', { deposit: '12.5', balance: '87.5' }))
  })

  it('every preset has a label in both languages', () => {
    for (const p of PAYMENT_PRESETS) expect(translations[lang][`payPlan.preset.${p.id}`]).toBeTruthy()
  })
})

describe('plan helpers', () => {
  it('older rows with no structured plan have no sentence (they keep their text)', () => {
    expect(paymentPlanText({ depositPercent: null }, () => '', 'en')).toBeNull()
    expect(paymentPlanText({}, () => '', 'en')).toBeNull()
    expect(paymentPlanText(null, () => '', 'en')).toBeNull()
  })

  it('opens a stored plan on the matching preset, else custom', () => {
    expect(presetOf(0, 0)).toBe('allOnDelivery')
    expect(presetOf(30, 0)).toBe('p30')
    expect(presetOf(30, null)).toBe('p30')
    expect(presetOf(50, 0)).toBe('p50')
    expect(presetOf(100, null)).toBe('allUpfront')
    expect(presetOf(100, 14)).toBe('allUpfront')
    expect(presetOf(30, 14)).toBe('custom')
    expect(presetOf(20, 0)).toBe('custom')
    expect(presetOf(null, null)).toBe('p30')
  })
})
