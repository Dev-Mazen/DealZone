import { orderStatusLabel, orderStatusVariant } from './orderStatus'
import { getTranslation } from '../hooks/useTranslation'

const VARIANTS = {
  rfq: {
    Draft: 'navy',
    Published: 'success',
    Closed: 'warning',
    Cancelled: 'error',
    Awarded: 'success',
    WaitingForSector: 'info',
    WaitingForConfirmation: 'warning',
  },
  offer: {
    Submitted: 'info',
    UnderReview: 'warning',
    Accepted: 'success',
    Rejected: 'error',
    Superseded: 'navy',
    Withdrawn: 'navy',
    Expired: 'error',
  },
  negotiation: {
    PendingSupplierResponse: 'warning',
    CounterofferPendingBuyerResponse: 'info',
    Accepted: 'success',
    Rejected: 'error',
    Cancelled: 'navy',
    Expired: 'navy',
  },
}

// Map numeric negotiation status codes to their string names
const NEGOTIATION_CODE_MAP = {
  0: 'PendingSupplierResponse',
  1: 'CounterofferPendingBuyerResponse',
  2: 'Accepted',
  3: 'Rejected',
  4: 'Expired',
  5: 'Cancelled',
}

/** statusMeta('negotiation', 2, isAr) or statusMeta('negotiation', 'Accepted', isAr) -> { label, variant } */
export function statusMeta(kind, status, isAr) {
  // Order (deal) statuses come from the single i18n list (utils/orderStatus.js).
  if (kind === 'deal' || kind === 'order') {
    return { label: orderStatusLabel(status, isAr ? 'ar' : 'en'), variant: orderStatusVariant(status) }
  }
  let key = status
  if (kind === 'negotiation' && (typeof status === 'number' || (typeof status === 'string' && /^\d+$/.test(status)))) {
    key = NEGOTIATION_CODE_MAP[Number(status)] ?? status
  }
  const variant = VARIANTS[kind]?.[key]
  if (!variant) return { label: String(status ?? ''), variant: 'navy' }
  return { label: getTranslation(`status.${kind}.${key}`, isAr ? 'ar' : 'en'), variant }
}

/** The status an RFQ is shown with: the backend's display status (adds the waiting states) or the stored one. */
export const rfqStatusOf = (rfq) => rfq?.displayStatus || rfq?.status
