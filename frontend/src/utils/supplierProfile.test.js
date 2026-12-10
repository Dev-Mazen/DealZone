import { describe, it, expect } from 'vitest'
import { yearsBucket, establishedYearFromYears, supplierProfilePayload } from './supplierProfile'

const now = new Date(2026, 5, 1)

describe('supplierProfile', () => {
  it.each([[0, 'lt1'], [0.5, 'lt1'], [1, 'y1_3'], [2, 'y1_3'], [3, 'y3_10'], [9, 'y3_10'], [10, 'y10'], [40, 'y10']])(
    '%s years is in %s', (n, key) => expect(yearsBucket(n)).toBe(key))
  it('has no bucket for empty or invalid input', () => {
    expect(yearsBucket('')).toBeNull()
    expect(yearsBucket('abc')).toBeNull()
    expect(yearsBucket(-1)).toBeNull()
  })
  it('turns years into a founding year', () => {
    expect(establishedYearFromYears(0, now)).toBe(2026)
    expect(establishedYearFromYears('6', now)).toBe(2020)
    expect(establishedYearFromYears('', now)).toBeNull()
    expect(establishedYearFromYears(500, now)).toBeNull()
    expect(establishedYearFromYears(1.5, now)).toBeNull()
  })
  it('builds the payload and keeps unanswered questions null', () => {
    expect(supplierProfilePayload({ minimumOrder: ' 500 m ', issuesInvoices: 'yes', yearsActive: '4' }, now))
      .toEqual({ minimumOrder: '500 m', issuesInvoices: true, establishedYear: 2022 })
    expect(supplierProfilePayload({ minimumOrder: '', issuesInvoices: '', yearsActive: '' }, now))
      .toEqual({ minimumOrder: null, issuesInvoices: null, establishedYear: null })
    expect(supplierProfilePayload({ issuesInvoices: 'no' }, now).issuesInvoices).toBe(false)
  })
})
