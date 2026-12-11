import { useState, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuthStore } from '../store/authStore'
import { usePermissions } from './usePermissions'
import { useRequireVerified } from './useRequireVerified'
import { useFeatureFlags, FEATURES } from './useFeatureFlags'
import DirectPurchaseModal from '../components/catalog/DirectPurchaseModal'
import NegotiationOfferModal from '../components/negotiations/NegotiationOfferModal'

/**
 * What the current viewer can do with a marketplace product (list card or detail page): the action state,
 * the order / negotiate handlers (feature flags + verification prompt) and the two modals to render.
 */
export function useProductActions() {
  const navigate = useNavigate()
  const user = useAuthStore((s) => s.user)
  const { isBuyer, isSupplier, isSystemAdmin } = usePermissions()
  const { requireVerified } = useRequireVerified()
  const { isEnabled } = useFeatureFlags()
  const [purchasing, setPurchasing] = useState(null)
  const [negotiating, setNegotiating] = useState(null)

  const onBuy = useCallback((p) => { if (requireVerified()) setPurchasing(p) }, [requireVerified])
  const onNegotiate = useCallback((p) => { if (requireVerified()) setNegotiating(p) }, [requireVerified])

  const actionState = !user
    ? 'guest'
    : isSystemAdmin
      ? 'admin'
      : isSupplier
        ? 'supplier'
        : isBuyer
          ? 'buyer' // unverified buyers see the buttons too; clicking opens the verification prompt
          : 'none'

  const modals = (
    <>
      <DirectPurchaseModal
        isOpen={!!purchasing}
        onClose={() => setPurchasing(null)}
        product={purchasing}
        onSuccess={(dealId) => {
          setPurchasing(null)
          navigate(dealId ? `/deals/${dealId}` : '/deals')
        }}
      />
      <NegotiationOfferModal
        isOpen={!!negotiating}
        onClose={() => setNegotiating(null)}
        product={negotiating}
        onSuccess={(negId) => {
          setNegotiating(null)
          navigate(`/negotiations/${negId}`)
        }}
      />
    </>
  )

  return {
    actionState,
    ownCompanyId: user?.company?.id,
    // Buy / negotiate only when their feature flags are ON (the API enforces the same).
    onBuy: isEnabled(FEATURES.DIRECT_PURCHASE) ? onBuy : undefined,
    onNegotiate: isEnabled(FEATURES.PRODUCT_NEGOTIATION) ? onNegotiate : undefined,
    modals,
  }
}
