import { formatNumber } from './format'

/** The presets of the payment plan: [id, deposit %, days after delivery for the balance (0 = on delivery)]. `custom` has none. */
export const PAYMENT_PRESETS = [
  { id: 'allOnDelivery', deposit: 0, balanceDays: 0 },
  { id: 'p30', deposit: 30, balanceDays: 0 },
  { id: 'p50', deposit: 50, balanceDays: 0 },
  { id: 'allUpfront', deposit: 100, balanceDays: null },
]
export const DEFAULT_PRESET = 'p30'
export const MAX_BALANCE_DAYS = 365

const isBlank = (v) => v === undefined || v === null || String(v).trim() === ''

/** Which preset a stored plan matches (else 'custom'), to open an earlier quote in the right mode. */
export function presetOf(depositPercent, balanceDueDays) {
  if (isBlank(depositPercent)) return DEFAULT_PRESET
  const dep = Number(depositPercent)
  const days = isBlank(balanceDueDays) ? 0 : Number(balanceDueDays)
  const hit = PAYMENT_PRESETS.find((p) => p.deposit === dep && (p.deposit === 100 || p.balanceDays === days))
  return hit ? hit.id : 'custom'
}

/**
 * The plan as one short sentence in the reader's language ("30% deposit / 70% on delivery").
 * `plan` = { depositPercent, balanceDueDays }. Returns null when there is no structured plan (older rows keep their text).
 */
export function paymentPlanText(plan, t, lang) {
  if (!plan || isBlank(plan.depositPercent)) return null
  const dep = Number(plan.depositPercent)
  const days = isBlank(plan.balanceDueDays) ? 0 : Number(plan.balanceDueDays)
  const n = (v) => formatNumber(v, lang, 2)
  if (dep >= 100) return t('payPlan.allUpfront')
  if (dep <= 0) return days > 0 ? t('payPlan.allAfterDelivery', { days: n(days) }) : t('payPlan.allOnDelivery')
  const args = { deposit: n(dep), balance: n(Math.round((100 - dep) * 100) / 100), days: n(days) }
  return days > 0 ? t('payPlan.splitAfter', args) : t('payPlan.split', args)
}
