import { useCallback } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useUIStore } from '../store/uiStore'
import { getTranslation } from './useTranslation'
import { catalogService } from '../shared/api/services/catalogService'
import { featureService } from '../shared/api/services/featureService'

/**
 * P2 T-05: enum values (roles, statuses, arrangements) are shown through i18n keys `<kind>.<value>`,
 * never raw. Unknown values fall back to the value with spaces, so nothing breaks when a new value arrives.
 */
export function enumLabel(kind, value, lang) {
  if (value == null || value === '') return '—'
  const key = `${kind}.${value}`
  const text = getTranslation(key, lang)
  return text === key ? String(value).replace(/([a-z])([A-Z])/g, '$1 $2') : text
}

export function useEnumLabel() {
  const lang = useUIStore((s) => (s.language === 'ar' ? 'ar' : 'en'))
  return useCallback((kind, value) => enumLabel(kind, value, lang), [lang])
}

/** Unit codes ("ton", "kg") → the unit symbol from the units table, per language. */
export function useUnitLabel() {
  const lang = useUIStore((s) => (s.language === 'ar' ? 'ar' : 'en'))
  const { data: units = [] } = useQuery({
    queryKey: ['catalog', 'units'],
    queryFn: () => catalogService.getUnits(),
    staleTime: 5 * 60_000,
  })
  return useCallback((code) => {
    if (!code) return ''
    const u = (Array.isArray(units) ? units : []).find((x) => x.code === code || x.symbolEn === code)
    if (!u) return code
    return (lang === 'ar' ? u.symbolAr || u.nameAr : u.symbolEn || u.nameEn) || code
  }, [units, lang])
}

/** Company industry-sector values → their name from the sector catalog, per language. */
export function useSectorLabel() {
  const lang = useUIStore((s) => (s.language === 'ar' ? 'ar' : 'en'))
  const { data: sectors = [] } = useQuery({
    queryKey: ['companies', 'industry-sectors'],
    queryFn: featureService.getIndustrySectors,
    staleTime: 5 * 60 * 1000,
  })
  return useCallback((value) => {
    if (!value) return ''
    const list = Array.isArray(sectors) ? sectors : []
    // old rows hold a short name ("Textiles", "Metals"): match the start of the catalog name
    const v = String(value).trim().toLowerCase()
    const s = list.find((x) => x.value === value || x.nameEn === value)
      || list.find((x) => String(x.nameEn || '').toLowerCase().startsWith(v))
    if (!s) {
      const k = `sectorName.${value}`
      const text = getTranslation(k, lang)
      return text === k ? value : text
    }
    return (lang === 'ar' ? s.nameAr : s.nameEn) || value
  }, [sectors, lang])
}

/** P2 T-13: direct orders store a terms key (old rows hold the English text); show it in the reader's language. */
const STANDARD_TERMS = ['terms.directPurchase.standard', 'Direct Purchase Standard Terms']
export function paymentTermsText(value, lang) {
  if (!value) return value
  return STANDARD_TERMS.includes(value) ? getTranslation('terms.directPurchase.standard', lang) : value
}
