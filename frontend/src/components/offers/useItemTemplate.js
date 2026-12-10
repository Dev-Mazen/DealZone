import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { catalogService } from '../../shared/api/services/catalogService'
import { flattenCategories, templateForCategory } from '../rfq/SpecFields'

/** The sector spec template of an RFQ item, to edit an alternative. Loads in the background; null until it is there. */
export function useItemTemplate() {
  const { data: categories } = useQuery({ queryKey: ['catalog', 'categories'], queryFn: () => catalogService.getCategories(), retry: false, staleTime: 5 * 60_000 })
  const { data: templates } = useQuery({ queryKey: ['catalog', 'sector-templates', 'signed-in'], queryFn: () => catalogService.getSectorTemplates(), retry: false, staleTime: 5 * 60_000 })
  const flat = useMemo(() => flattenCategories(categories), [categories])
  return (rfqItem) => templateForCategory(templates, flat, rfqItem?.categoryId)
}
