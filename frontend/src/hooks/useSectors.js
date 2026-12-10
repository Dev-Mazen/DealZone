import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { catalogService } from '../shared/api/services/catalogService'
import { useUIStore } from '../store/uiStore'
import { useAuthStore } from '../store/authStore'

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
  // The sector templates carry each sector's wording and icon. Closed sectors' templates are for signed-in users only.
  const signedIn = useAuthStore((s) => s.isAuthenticated)
  const { data: templates } = useQuery({
    queryKey: ['catalog', 'sector-templates', signedIn ? 'signed-in' : 'public'],
    queryFn: () => catalogService.getSectorTemplates(),
    staleTime: 5 * 60_000,
    retry: false,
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
          wording: (Array.isArray(templates) ? templates : []).find((tpl) => tpl.sectorId === c.id)?.wording || null,
          icon: (Array.isArray(templates) ? templates : []).find((tpl) => tpl.sectorId === c.id)?.wording?.icon || null,
          // the sector's direct sub-categories, when it has any
          subCategories: c.subCategories || [],
        })),
    [data, lang, templates]
  )
  return { sectors, isLoading }
}
