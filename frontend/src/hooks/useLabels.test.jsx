import { describe, it, expect } from 'vitest'
import { enumLabel } from './useLabels'

// P2 T-05: enum values are shown through i18n keys, never raw, in both languages.
const ENUMS = {
  role: ['Owner', 'Admin', 'ProcurementManager', 'SalesManager', 'Member'],
  'verification.status': ['Pending', 'UnderReview', 'Approved', 'Rejected', 'ChangesRequired'],
  docStatus: ['Pending', 'Approved', 'Rejected'],
  'legacyShipment.status': ['Pending', 'Assigned', 'PickedUp', 'InTransit', 'OutForDelivery', 'Delivered', 'Failed', 'Cancelled'],
  arrangement: ['SupplierArranged', 'DealZoneArranged'],
}

describe.each(['ar', 'en'])('enumLabel (%s)', (lang) => {
  it.each(Object.entries(ENUMS))('every %s value has a label', (kind, values) => {
    values.forEach((v) => {
      const text = enumLabel(kind, v, lang)
      if (lang === 'ar') expect(text).toMatch(/[؀-ۿ]/)
      else expect(text).not.toBe(`${kind}.${v}`)
    })
  })

  it('an unknown value falls back to readable text, and empty to a dash', () => {
    expect(enumLabel('role', 'NewRoleName', lang)).toBe('New Role Name')
    expect(enumLabel('role', null, lang)).toBe('—')
  })
})

it('Owner reads as المالك in Arabic and Owner in English', () => {
  expect(enumLabel('role', 'Owner', 'ar')).toBe('المالك')
  expect(enumLabel('role', 'Owner', 'en')).toBe('Owner')
})
