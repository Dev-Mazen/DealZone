import { useMemo } from 'react'
import { useUIStore } from '../store/uiStore'
import { useCurrencyStore } from '../store/currencyStore'
import {
  formatCurrency, formatDate, formatDateTime, formatMonth, formatNumber, formatQuantity, formatRelativeTime, currencyLabel, localeOf,
} from '../utils/format'

/**
 * P2 T-03 / T-04: the one formatter for dates, numbers and money, bound to the current language
 * (re-renders when the language changes). Arabic uses Latin digits with Arabic month names and «ج.م».
 */
export function useFormat() {
  const lang = useUIStore((s) => (s.language === 'ar' ? 'ar' : 'en'))
  const platform = useCurrencyStore((s) => s.currency)
  return useMemo(() => ({
    lang,
    locale: localeOf(lang),
    date: (iso) => formatDate(iso, lang),
    dateTime: (iso) => formatDateTime(iso, lang),
    month: (iso) => formatMonth(iso, lang),
    relative: (iso) => formatRelativeTime(iso, lang),
    number: (v, maxDecimals = 2) => formatNumber(v, lang, maxDecimals),
    quantity: (v) => formatQuantity(v, lang),
    currency: (amount, currency = platform, decimals) => formatCurrency(amount, lang, decimals, currency),
    currencyLabel: (currency = platform) => currencyLabel(lang, currency),
  }), [lang, platform])
}
