import { describe, it, expect } from 'vitest'
import { translations, getTranslation } from './useTranslation'
import { translateErrorCodes, fallbackForStatus } from '../shared/api/axios'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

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
    'phone.required', 'phone.invalid', 'company.notApproved', 'sector.closed', 'category.outsideCompanySector', 'negotiation.note.tooLong', 'negotiation.note.contact', 'feature.disabled',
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

describe('every backend error code has Arabic and English text (T-07)', () => {
  const source = readFileSync(resolve(process.cwd(), '../backend/src/DealZone.Domain/Exceptions/ErrorCodes.cs'), 'utf8')
  const codes = [...source.matchAll(/public const string \w+ = "([^"]+)";/g)].map((m) => m[1]).filter((c) => c !== 'dz.code')

  it('finds the codes', () => expect(codes.length).toBeGreaterThan(80))

  it.each(codes)('%s is translated in both languages', (code) => {
    expect(getTranslation(code, 'en')).not.toBe(code)
    expect(getTranslation(code, 'ar')).toMatch(/[؀-ۿ]/)
  })
})

describe('general fallback for 403/404/409 without a code (T-07)', () => {
  it.each([403, 404, 409, 429, 500])('status %s has Arabic and English text', (status) => {
    expect(fallbackForStatus(status, 'en')).toBeTruthy()
    expect(fallbackForStatus(status, 'ar')).toMatch(/[؀-ۿ]/)
  })
  it('has none for other statuses', () => expect(fallbackForStatus(400, 'ar')).toBeNull())
})
