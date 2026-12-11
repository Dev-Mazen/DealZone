import { useQuery } from '@tanstack/react-query'
import { featureService } from '../shared/api/services/featureService'

// Flag names as returned by GET /api/v1/features (camelCase).
export const FEATURES = {
  PRODUCT_CATALOG: 'productCatalog',
  DIRECT_PURCHASE: 'directPurchase',
  PRODUCT_NEGOTIATION: 'productNegotiation',
  OFF_SCOPE_SUPPLIER_SECTORS: 'offScopeSupplierSectors',
  ADMIN_SHIPPING_PARTNERS: 'adminShippingPartners',
  LEGAL_PAGES: 'legalPages',
}

/**
 * True only when the flag is explicitly true. Missing/unknown flags are OFF.
 * The backend already applies dependencies (e.g. directPurchase needs productCatalog);
 * we re-apply them here so the UI never shows more than the API allows.
 */
export function isFeatureEnabled(flags, name) {
  if (!flags || flags[name] !== true) return false
  if (name === FEATURES.DIRECT_PURCHASE || name === FEATURES.PRODUCT_NEGOTIATION) {
    return flags[FEATURES.PRODUCT_CATALOG] === true
  }
  return true
}

/**
 * Feature flags from the API. While loading (or on error) everything is OFF,
 * so a hidden feature never flashes on screen.
 */
export function useFeatureFlags() {
  const query = useQuery({
    queryKey: ['features'],
    queryFn: featureService.getFlags,
    staleTime: 5 * 60 * 1000,
    retry: 1,
  })

  const flags = query.data || {}
  return {
    flags,
    isLoading: query.isLoading,
    isEnabled: (name) => isFeatureEnabled(flags, name),
  }
}
