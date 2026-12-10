import { useCallback, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { referenceService } from '../shared/api/services/referenceService'

// Same normalisation as the backend GovernorateMatcher: case, spaces/dashes, hamza/taa-marbuta/alef-maqsura, tashkeel.
export const cleanGovernorate = (s) =>
  String(s ?? '')
    .toLowerCase()
    .replace(/[ً-ٟ]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[\s\-_'.]/g, '')

/** The governorate row matching a code, Arabic or English name (old free-text values too), or null. */
export function matchGovernorate(list, raw) {
  const c = cleanGovernorate(raw)
  if (!c || !list) return null
  return list.find((g) => [g.code, g.nameEn, g.nameAr].some((n) => cleanGovernorate(n) === c)) || null
}

/**
 * Governorates come from the API (Governorates table), cached for an hour.
 * The form value stays the English name, so the existing text column keeps its format;
 * the backend maps it to the code.
 */
export function useGovernorates(isAr) {
  const query = useQuery({
    queryKey: ['governorates'],
    queryFn: () => referenceService.getGovernorates(),
    staleTime: 60 * 60 * 1000,
    gcTime: 24 * 60 * 60 * 1000,
    retry: 1,
  })
  const list = useMemo(() => query.data || [], [query.data])

  const options = useMemo(
    () =>
      list
        .map((g) => ({ key: g.code, code: g.code, value: g.nameEn, label: isAr ? g.nameAr : g.nameEn }))
        .sort((a, b) => a.label.localeCompare(b.label, isAr ? 'ar' : 'en')),
    [list, isAr]
  )

  /** Stored form value ('' when unknown) for any old value. */
  const normalize = useCallback((raw) => matchGovernorate(list, raw)?.nameEn || '', [list])

  /** Display name in the current language; unknown values are shown as they are. */
  const label = useCallback(
    (raw) => {
      const g = matchGovernorate(list, raw)
      return g ? (isAr ? g.nameAr : g.nameEn) : raw || ''
    },
    [list, isAr]
  )

  /** "City, Governorate" text (any stored language): every comma-separated part that is a governorate follows the page language. */
  const place = useCallback(
    (raw) =>
      String(raw ?? '')
        .split(/\s*[,،]\s*/)
        .filter(Boolean)
        .map((part) => label(part))
        .filter((part, i, all) => all.indexOf(part) === i)
        .join(isAr ? '، ' : ', '),
    [label, isAr]
  )

  return { governorates: list, options, normalize, label, place, isLoading: query.isLoading, isError: query.isError }
}
