/**
 * Formatting utilities for DealZone — the single source for numbers, dates and money (P2 T-03 / T-04).
 * Components use the `useFormat()` hook, which binds these to the current language.
 * - Arabic: Latin digits 0-9 with Arabic month names; currency «ج.م» after the amount.
 * - English: en-US; currency "EGP" before the amount.
 * When `lang` is omitted, the current UI language is used (never a hard-coded English default).
 */
import { useUIStore } from '../store/uiStore'
import { getTranslation } from '../hooks/useTranslation'
import { useCurrencyStore } from '../store/currencyStore'

/** Current UI language ('ar' | 'en'). */
export function currentLang() {
  try { return useUIStore.getState().language === 'ar' ? 'ar' : 'en' } catch { return 'en' }
}

/** The Intl locale for a language: Arabic month names with Latin digits, or en-US. */
export function localeOf(lang = currentLang()) {
  return lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US'
}

function toNumber(value) {
  if (value == null || value === '') return null
  const num = typeof value === 'string' ? parseFloat(value) : value
  return Number.isNaN(num) ? null : num
}

// ============================================================
// Numbers
// ============================================================

export function formatNumber(value, lang = currentLang(), maxDecimals = 2) {
  const num = toNumber(value)
  if (num == null) return '—'
  return new Intl.NumberFormat(localeOf(lang), { minimumFractionDigits: 0, maximumFractionDigits: maxDecimals }).format(num)
}

// ============================================================
// Currency
// ============================================================

/** The platform currency (Platform:Currency), 'EGP' until the settings load. */
export function platformCurrency() {
  try { return useCurrencyStore.getState().currency || 'EGP' } catch { return 'EGP' }
}

/** The currency label per language: «ج.م» / "EGP" for Egyptian pounds, otherwise the ISO code. */
export function currencyLabel(lang = currentLang(), currency = platformCurrency()) {
  const code = (currency || platformCurrency()).toUpperCase()
  if (code === 'EGP') return lang === 'ar' ? 'ج.م' : 'EGP'
  return code
}

export function formatCurrency(amount, lang = currentLang(), decimals, currency = platformCurrency()) {
  const num = toNumber(amount)
  if (num == null) return '—'

  const minDec = decimals !== undefined ? decimals : (num % 1 === 0 ? 0 : 2)
  const maxDec = decimals !== undefined ? decimals : 2
  const n = new Intl.NumberFormat(localeOf(lang), { minimumFractionDigits: minDec, maximumFractionDigits: maxDec }).format(num)
  const label = currencyLabel(lang, currency)
  return lang === 'ar' ? `${n} ${label}` : `${label} ${n}`
}

// ============================================================
// Quantities (up to 4 decimal places, no trailing zeros)
// ============================================================

export function formatQuantity(value, lang = currentLang()) {
  return formatNumber(value, lang, 4)
}

// ============================================================
// Dates
// ============================================================

export function formatDate(iso, lang = currentLang()) {
  if (!iso) return '—'
  try {
    return new Intl.DateTimeFormat(localeOf(lang), {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(new Date(iso))
  } catch {
    return iso
  }
}

/** P2 T-08: "Dec 2026" / «ديسمبر 2026» for a month-start date sent by the server (read in UTC so the month never shifts). */
export function formatMonth(iso, lang = currentLang()) {
  if (!iso) return '—'
  try {
    return new Intl.DateTimeFormat(localeOf(lang), { year: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(iso))
  } catch {
    return iso
  }
}

export function formatDateTime(iso, lang = currentLang()) {
  if (!iso) return '—'
  try {
    return new Intl.DateTimeFormat(localeOf(lang), {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso))
  } catch {
    return iso
  }
}

export function formatRelativeTime(iso, lang = currentLang()) {
  if (!iso) return '—'
  try {
    const diff = Date.now() - new Date(iso).getTime()
    const minutes = Math.floor(diff / 60_000)
    const hours = Math.floor(diff / 3_600_000)
    const days = Math.floor(diff / 86_400_000)

    const rtf = new Intl.RelativeTimeFormat(localeOf(lang), { numeric: 'auto' })

    if (minutes < 1) return getTranslation('format.justNow', lang)
    if (minutes < 60) return rtf.format(-minutes, 'minute')
    if (hours < 24) return rtf.format(-hours, 'hour')
    return rtf.format(-days, 'day')
  } catch {
    return formatDate(iso, lang)
  }
}

// ============================================================
// File size
// ============================================================

export function formatFileSize(bytes) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1_048_576) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1_048_576).toFixed(1)} MB`
}

// ============================================================
// Localized field helper (bilingual backend fields)
// ============================================================

export function getLocalizedField(obj, fieldBase, lang) {
  if (!obj) return ''
  const primary = lang === 'ar' ? `${fieldBase}Ar` : `${fieldBase}En`
  const fallback = lang === 'ar' ? `${fieldBase}En` : `${fieldBase}Ar`
  return obj[primary] || obj[fallback] || obj[fieldBase] || ''
}

// ============================================================
// Status label maps
// ============================================================

export const rfqStatusColors = {
  Draft: 'badge-navy',
  Published: 'badge-info',
  Closed: 'badge-warning',
  Cancelled: 'badge-error',
}

export const offerStatusColors = {
  Submitted: 'badge-info',
  UnderReview: 'badge-warning',
  Accepted: 'badge-success',
  Rejected: 'badge-error',
  Superseded: 'badge-navy',
  Withdrawn: 'badge-navy',
  Expired: 'badge-warning',
}

export const dealStatusColors = {
  AwaitingQuotes: 'badge-navy',
  QuotesReceived: 'badge-info',
  Confirmed: 'badge-info',
  DepositPaid: 'badge-cyan',
  Delivered: 'badge-cyan',
  Completed: 'badge-success',
  Rated: 'badge-success',
  Disputed: 'badge-error',
  Cancelled: 'badge-error',
  Legacy: 'badge-warning',
}

export const verificationStatusColors = {
  Pending: 'badge-navy',
  UnderReview: 'badge-warning',
  Approved: 'badge-success',
  Rejected: 'badge-error',
  ChangesRequired: 'badge-warning',
}

export const shipmentStatusColors = {
  Pending: 'badge-navy',
  Assigned: 'badge-info',
  PickedUp: 'badge-cyan',
  InTransit: 'badge-cyan',
  OutForDelivery: 'badge-info',
  Delivered: 'badge-success',
  Failed: 'badge-error',
  Cancelled: 'badge-error',
}

export const disputeStatusColors = {
  Open: 'badge-error',
  UnderReview: 'badge-warning',
  Resolved: 'badge-success',
  Dismissed: 'badge-navy',
}

export function rfqStatusVariant(status) {
  return { Draft: 'navy', Published: 'info', Closed: 'warning', Cancelled: 'error' }[status] ?? 'gray'
}

export function offerStatusVariant(status) {
  return {
    Submitted: 'info',
    UnderReview: 'warning',
    Accepted: 'success',
    Rejected: 'error',
    Superseded: 'gray',
    Withdrawn: 'gray',
    Expired: 'warning',
  }[status] ?? 'gray'
}

export { orderStatusVariant as dealStatusVariant } from './orderStatus'

export function verificationStatusVariant(status) {
  return {
    Pending: 'navy',
    UnderReview: 'warning',
    Approved: 'success',
    Rejected: 'error',
    ChangesRequired: 'warning',
  }[status] ?? 'gray'
}

export function shipmentStatusVariant(status) {
  return {
    Pending: 'navy',
    Assigned: 'info',
    PickedUp: 'cyan',
    InTransit: 'cyan',
    OutForDelivery: 'info',
    Delivered: 'success',
    Failed: 'error',
    Cancelled: 'error',
  }[status] ?? 'gray'
}

export function disputeStatusVariant(status) {
  return {
    Open: 'error',
    UnderReview: 'warning',
    Resolved: 'success',
    Dismissed: 'gray',
  }[status] ?? 'gray'
}

