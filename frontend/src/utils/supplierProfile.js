// Quick supplier answers at sign-up, mapped to the existing company fields.
// "Years active" is stored as the founding year (Company.EstablishedYear), so it never needs to be edited as time passes.

export const YEARS_CHOICES = [
  { key: 'lt1', value: 0 },
  { key: 'y1_3', value: 2 },
  { key: 'y3_10', value: 6 },
  { key: 'y10', value: 10 },
]

/** Which chip a typed number of years falls under; null when empty or invalid. */
export function yearsBucket(years) {
  if (years === '' || years == null) return null
  const n = Number(years)
  if (!Number.isFinite(n) || n < 0) return null
  if (n < 1) return 'lt1'
  if (n < 3) return 'y1_3'
  if (n < 10) return 'y3_10'
  return 'y10'
}

/** Years active -> founding year; null when empty or not a sensible number. */
export function establishedYearFromYears(years, now = new Date()) {
  if (years === '' || years == null) return null
  const n = Number(years)
  if (!Number.isInteger(n) || n < 0 || n > 120) return null
  const year = now.getFullYear() - n
  return year >= 1900 ? year : null
}

/** The extra fields sent with the company only for suppliers; buyers send nothing here. */
export function supplierProfilePayload(values, now = new Date()) {
  const minimumOrder = values.minimumOrder?.trim()
  return {
    minimumOrder: minimumOrder || null,
    issuesInvoices: values.issuesInvoices === 'yes' ? true : values.issuesInvoices === 'no' ? false : null,
    establishedYear: establishedYearFromYears(values.yearsActive, now),
  }
}
