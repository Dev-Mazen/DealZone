import { useQuery } from '@tanstack/react-query'
import { featureService } from '../shared/api/services/featureService'

/** P2 L-08: configurable values (e.g. the VAT rate) come from the API, never from a constant in the UI. */
export function usePublicSettings() {
  const query = useQuery({
    queryKey: ['public-settings'],
    queryFn: featureService.getPublicSettings,
    staleTime: 30 * 60 * 1000,
    retry: 1,
  })
  return { settings: query.data || null, isLoading: query.isLoading }
}

/**
 * Estimate shown before a direct order. The server computes the real amounts.
 * Returns vat/total = null while the VAT rate is unknown, so the UI never shows a guessed tax.
 */
export function orderEstimate(quantity, unitPrice, vatRate) {
  const subtotal = (Number(quantity) || 0) * (Number(unitPrice) || 0)
  if (typeof vatRate !== 'number' || Number.isNaN(vatRate)) return { subtotal, vat: null, total: null }
  const vat = Math.round(subtotal * vatRate)
  return { subtotal, vat, total: subtotal + vat }
}
