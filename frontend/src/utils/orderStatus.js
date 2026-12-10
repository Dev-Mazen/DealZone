import { getTranslation } from '../hooks/useTranslation'

// Single source for order (deal) statuses in the UI. Names match backend OrderStatus.
export const ORDER_STATUSES = [
  'AwaitingQuotes', 'QuotesReceived', 'Confirmed', 'DepositPaid', 'Delivered',
  'Completed', 'Rated', 'Disputed', 'Cancelled', 'Legacy',
]

// The main path shown as steps on the order page.
export const ORDER_FLOW = ['Confirmed', 'DepositPaid', 'Delivered', 'Completed', 'Rated']

const VARIANTS = {
  AwaitingQuotes: 'navy',
  QuotesReceived: 'info',
  Confirmed: 'info',
  DepositPaid: 'cyan',
  Delivered: 'cyan',
  Completed: 'success',
  Rated: 'success',
  Disputed: 'error',
  Cancelled: 'error',
  Legacy: 'warning',
}

export const orderStatusVariant = (status) => VARIANTS[status] ?? 'navy'

// Direct orders reuse AwaitingQuotes / QuotesReceived with their own wording (item 12).
const DIRECT_PRE_CONFIRMATION = ['AwaitingQuotes', 'QuotesReceived']

// Some admin endpoints return the enum as a number (backend OrderStatus values); turn it into the name.
const STATUS_BY_NUMBER = {
  10: 'AwaitingQuotes', 20: 'QuotesReceived', 30: 'Confirmed', 40: 'DepositPaid', 50: 'Delivered',
  60: 'Completed', 70: 'Rated', 80: 'Disputed', 90: 'Cancelled', 99: 'Legacy',
}
export const normalizeOrderStatus = (status) => STATUS_BY_NUMBER[status] ?? status

export const orderStatusLabel = (status, lang, source) => {
  status = normalizeOrderStatus(status)
  if (!ORDER_STATUSES.includes(status)) return String(status ?? '')
  if (source === 'DirectPurchase' && DIRECT_PRE_CONFIRMATION.includes(status)) return getTranslation(`orderStatus.direct.${status}`, lang)
  return getTranslation(`orderStatus.${status}`, lang)
}

// History notes written by the backend; unknown notes are not shown as text.
const KNOWN_EVENTS = new Set([
  'order.created', 'po.confirmedByBuyer', 'po.confirmedBySupplier', 'delivery.receivedMatchesSpec',
  'balance.confirmed', 'deposit.confirmed', 'deposit.notRequired', 'cancel.beforePoConfirmed', 'cancel.mutual', 'dispute.opened',
  'dispute.resumed', 'dispute.cancelled', 'review.bothParties', 'admin.change', 'order.completedNoBalance', 'po.reissued',
  'receipt.depositUploaded', 'receipt.balanceUploaded', 'receipt.depositNotReceived', 'receipt.balanceNotReceived',
  'directOrder.supplierConfirmed', 'directOrder.priceChanged', 'directOrder.priceAccepted', 'directOrder.declined', 'directOrder.withdrawn',
])

export function orderEventLabel(note, lang) {
  if (!note) return null
  if (note.startsWith('migrated:')) return getTranslation('orderEvent.migrated', lang)
  if (note.startsWith('admin:')) return getTranslation('orderEvent.admin.change', lang)
  return KNOWN_EVENTS.has(note) ? getTranslation(`orderEvent.${note}`, lang) : null
}
