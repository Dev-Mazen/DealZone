import { describe, it, expect } from 'vitest'
import { translations, getTranslation } from './useTranslation'
import { translateErrorCodes } from '../shared/api/axios'

// Permanent bilingual rule: every key must exist, non-empty, in both Arabic and English.
describe('i18n parity (ar/en)', () => {
  const en = Object.keys(translations.en)
  const ar = Object.keys(translations.ar)

  it('has no key that exists only in English', () => {
    expect(en.filter((k) => !(k in translations.ar))).toEqual([])
  })

  it('has no key that exists only in Arabic', () => {
    expect(ar.filter((k) => !(k in translations.en))).toEqual([])
  })

  it('has no empty translation in either language', () => {
    const empty = [...en.filter((k) => !String(translations.en[k]).trim()), ...ar.filter((k) => !String(translations.ar[k]).trim()).map((k) => `ar:${k}`)]
    expect(empty).toEqual([])
  })

  it('Arabic texts contain Arabic letters (not a copied English string)', () => {
    const allowLatin = new Set(['phone.placeholder'])
    const latinOnly = ar.filter((k) => !allowLatin.has(k) && !/[؀-ۿ]/.test(translations.ar[k]))
    expect(latinOnly).toEqual([])
  })
})

describe('API error codes are translated in both languages', () => {
  const codes = [
    'verification.fileMissing', 'verification.documentsRequired', 'verification.documentFileMissing',
    'verification.fieldVisitRequired', 'verification.documentRequired',
    'phone.required', 'phone.invalid', 'negotiation.note.tooLong', 'negotiation.note.contact', 'feature.disabled',
  ]

  it.each(codes)('%s exists in ar and en', (code) => {
    expect(getTranslation(code, 'en')).not.toBe(code)
    expect(getTranslation(code, 'ar')).toMatch(/[؀-ۿ]/)
  })

  it.each(['ar', 'en'])('uses the code, not the English detail (%s)', (lang) => {
    const msg = translateErrorCodes({ status: 409, detail: 'Cannot approve: ...', code: 'verification.fileMissing' }, lang)
    expect(msg).toBe(getTranslation('verification.fileMissing', lang))
  })

  it.each(['ar', 'en'])('translates validation errorCodes per field (%s)', (lang) => {
    const msg = translateErrorCodes({ status: 400, errors: { PhoneNumber: ['Mobile number is required.'] }, errorCodes: { PhoneNumber: ['phone.required'] } }, lang)
    expect(msg).toBe(getTranslation('phone.required', lang))
  })

  it('returns null for unknown codes so the server message is kept', () => {
    expect(translateErrorCodes({ code: 'something.unknown' }, 'ar')).toBeNull()
    expect(translateErrorCodes({}, 'en')).toBeNull()
  })
})
