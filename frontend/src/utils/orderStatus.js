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

export const orderStatusLabel = (status, lang) =>
  ORDER_STATUSES.includes(status) ? getTranslation(`orderStatus.${status}`, lang) : String(status ?? '')

// History notes written by the backend; unknown notes are not shown as text.
const KNOWN_EVENTS = new Set([
  'order.created', 'po.confirmedByBuyer', 'po.confirmedBySupplier', 'delivery.receivedMatchesSpec',
  'balance.confirmed', 'deposit.confirmed', 'cancel.beforePoConfirmed', 'cancel.mutual', 'dispute.opened',
  'dispute.resumed', 'dispute.cancelled', 'review.bothParties', 'admin.change', 'order.completedNoBalance', 'po.reissued',
  'receipt.depositUploaded', 'receipt.balanceUploaded', 'receipt.depositNotReceived', 'receipt.balanceNotReceived',
])

export function orderEventLabel(note, lang) {
  if (!note) return null
  if (note.startsWith('migrated:')) return getTranslation('orderEvent.migrated', lang)
  if (note.startsWith('admin:')) return getTranslation('orderEvent.admin.change', lang)
  return KNOWN_EVENTS.has(note) ? getTranslation(`orderEvent.${note}`, lang) : null
}
