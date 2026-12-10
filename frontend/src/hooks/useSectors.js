import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { catalogService } from '../shared/api/services/catalogService'
import { useUIStore } from '../store/uiStore'

/**
 * P2 A-06: the sectors are the root categories of the sector table. Names come from the table per language;
 * `isOpen` is the SectorGate flag the admin flips. Closed sectors are listed with a "Coming soon" badge,
 * never hidden and never opened to suppliers or products.
 */
export function useSectors() {
  const lang = useUIStore((s) => (s.language === 'ar' ? 'ar' : 'en'))
  const { data, isLoading } = useQuery({
    queryKey: ['catalog', 'categories'],
    queryFn: () => catalogService.getCategories(),
    staleTime: 60_000,
  })
  const sectors = useMemo(
    () =>
      (Array.isArray(data) ? data : [])
        .filter((c) => !c.parentCategoryId && (c.isMarketplaceAllowed ?? true))
        .map((c) => ({
          id: c.id,
          code: c.code,
          nameEn: c.nameEn || c.nameAr,
          name: (lang === 'ar' ? c.nameAr : c.nameEn) || c.nameAr || c.nameEn,
          isOpen: c.isOpen !== false,
        })),
    [data, lang]
  )
  return { sectors, isLoading }
}
