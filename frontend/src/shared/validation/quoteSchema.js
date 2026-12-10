import { z } from 'zod'
import { negotiationNoteError } from './negotiationNote'
import { changedAltValues } from './quoteItems'

// Messages are i18n keys; the form renders them with t(). Same rules as backend QuoteRules / OfferValidators.
export const DELIVERY_SCOPES = ['SelectedGovernorates', 'AllEgypt', 'WarehousePickup']

/** Typo guard for day counts, not a business rule. */
export const MAX_QUOTE_DAYS = 365

const hasTwoDecimalsMax = (v) => /^\d+(\.\d{1,2})?$/.test(String(v).trim())
const isBlank = (v) => v === undefined || v === null || String(v).trim() === ''

const note = z.string().optional().superRefine((v, ctx) => {
  const err = negotiationNoteError(v)
  if (err) ctx.addIssue({ code: z.ZodIssueCode.custom, message: err })
})

const price = z
  .union([z.string(), z.number()])
  .refine((v) => !isBlank(v) && Number(v) > 0, 'quote.price.required')
  .refine((v) => isBlank(v) || hasTwoDecimalsMax(v), 'quote.price.decimals')

/** Offer form schema (submit and revise). */
export function buildQuoteSchema({ revise = false } = {}) {
  return z
    .object({
      deliveryLeadTimeDays: z.coerce.number({ error: 'quote.leadTime.invalid' }).int('quote.leadTime.invalid').positive('quote.leadTime.invalid').max(MAX_QUOTE_DAYS, 'quote.leadTime.invalid'),
      // how long the quote stays valid: any whole number of days (chips are shortcuts)
      validityDays: z.coerce.number({ error: 'quote.validity.invalid' }).int('quote.validity.invalid').min(1, 'quote.validity.invalid').max(MAX_QUOTE_DAYS, 'quote.validity.invalid'),
      paymentTerms: note,
      notes: note,
      changeSummary: revise ? z.string().trim().min(5, 'quote.changeSummary.required').max(300, 'negotiation.note.tooLong') : z.any().optional(),
      // payment plan: deposit 0 = all on delivery, 100 = all upfront; the balance is due on delivery (0) or N days after it
      paymentPreset: z.string().optional(),
      depositPercent: z
        .union([z.string(), z.number()])
        .optional()
        .refine((v) => isBlank(v) || (hasTwoDecimalsMax(v) && Number(v) >= 0 && Number(v) <= 100), 'quote.deposit.invalid'),
      balanceDueDays: z
        .union([z.string(), z.number()])
        .optional()
        .refine((v) => isBlank(v) || (/^\d+$/.test(String(v).trim()) && Number(v) <= MAX_QUOTE_DAYS), 'quote.balance.invalid'),
      deliveryScope: z.string().refine((v) => DELIVERY_SCOPES.includes(v), 'quote.deliveryScope.required'),
      deliveryGovernorateCodes: z.array(z.string()).optional(),
      deliveryCost: z.union([z.string(), z.number()]).optional(),
      items: z
        .array(
          z
            .object({
              rfqItemId: z.string(),
              unitPrice: price,
              // partial quantities are fine: any amount from just above zero up to what the buyer asked for
              offeredQuantity: z.union([z.string(), z.number()]).refine((v) => !isBlank(v) && Number(v) > 0, 'quote.qty.invalid'),
              requestedQuantity: z.union([z.string(), z.number()]).optional(),
              notes: note,
              isAlternative: z.boolean().optional(),
              altValues: z.record(z.string(), z.any()).optional(),
              buyerValues: z.record(z.string(), z.any()).optional(),
            })
            .superRefine((it, ctx) => {
              if (!isBlank(it.requestedQuantity) && Number(it.offeredQuantity) > Number(it.requestedQuantity)) {
                ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['offeredQuantity'], message: 'quote.qty.tooHigh' })
              }
              if (it.isAlternative && Object.keys(changedAltValues(it.altValues, it.buyerValues)).length === 0) {
                ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['altValues'], message: 'quote.alt.none' })
              }
            })
        )
        .min(1),
    })
    .superRefine((d, ctx) => {
      if (d.paymentPreset === 'custom' && isBlank(d.depositPercent)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['depositPercent'], message: 'quote.deposit.invalid' })
      }
      if (d.deliveryScope === 'SelectedGovernorates' && !(d.deliveryGovernorateCodes?.length > 0)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['deliveryGovernorateCodes'], message: 'quote.deliveryGovernorates.required' })
      }
      if (d.deliveryScope && d.deliveryScope !== 'WarehousePickup') {
        if (isBlank(d.deliveryCost) || !hasTwoDecimalsMax(d.deliveryCost) || Number(d.deliveryCost) < 0) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['deliveryCost'], message: 'quote.deliveryCost.invalid' })
        }
      }
    })
}

/** API payload for the quote terms (deposit blank = null → the platform default applies; no balance timing when all is upfront). */
export function quoteTermsPayload(d) {
  const pickup = d.deliveryScope === 'WarehousePickup'
  const deposit = isBlank(d.depositPercent) ? null : Number(d.depositPercent)
  return {
    depositPercent: deposit,
    balanceDueDays: deposit == null || deposit >= 100 ? null : isBlank(d.balanceDueDays) ? 0 : Number(d.balanceDueDays),
    deliveryScope: d.deliveryScope,
    deliveryGovernorateCodes: d.deliveryScope === 'SelectedGovernorates' ? d.deliveryGovernorateCodes || [] : [],
    deliveryCost: pickup ? 0 : Number(d.deliveryCost),
    // kept for older readers: "included" = delivered at no extra cost
    shippingIncluded: !pickup && Number(d.deliveryCost) === 0,
  }
}

const pad = (n) => String(n).padStart(2, '0')

/** Last moment of the day, `days` days from `from`: the quote is valid through that whole day. */
export function validityEndOf(days, from = new Date()) {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + Number(days), 23, 59, 59)
  return d
}

export function toLocalDateInput(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** Whole days from today to a stored validity date (at least 1), to refill the field when revising. A validity ending late on day N counts as N. */
export function validityDaysFrom(dateText, from = new Date()) {
  const end = new Date(dateText)
  if (Number.isNaN(end.getTime())) return 7
  const start = new Date(from.getFullYear(), from.getMonth(), from.getDate())
  return Math.min(MAX_QUOTE_DAYS, Math.max(1, Math.floor((end - start) / 86400000)))
}
