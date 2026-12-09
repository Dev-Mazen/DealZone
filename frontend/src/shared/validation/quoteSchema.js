import { z } from 'zod'
import { negotiationNoteError } from './negotiationNote'

// Messages are i18n keys; the form renders them with t(). Same rules as backend QuoteRules / OfferValidators.
export const DELIVERY_SCOPES = ['SelectedGovernorates', 'AllEgypt', 'WarehousePickup']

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
      deliveryLeadTimeDays: z.coerce.number({ invalid_type_error: 'quote.leadTime.invalid' }).int('quote.leadTime.invalid').positive('quote.leadTime.invalid'),
      validityDateUtc: z.string().min(1, 'quote.validity.required'),
      paymentTerms: note,
      notes: note,
      changeSummary: revise ? z.string().trim().min(5, 'quote.changeSummary.required').max(300, 'negotiation.note.tooLong') : z.any().optional(),
      depositPercent: z
        .union([z.string(), z.number()])
        .optional()
        .refine((v) => isBlank(v) || (hasTwoDecimalsMax(v) && Number(v) >= 1 && Number(v) <= 100), 'quote.deposit.invalid'),
      deliveryScope: z.string().refine((v) => DELIVERY_SCOPES.includes(v), 'quote.deliveryScope.required'),
      deliveryGovernorateCodes: z.array(z.string()).optional(),
      deliveryCost: z.union([z.string(), z.number()]).optional(),
      items: z
        .array(
          z.object({
            rfqItemId: z.string(),
            unitPrice: price,
            offeredQuantity: z.coerce.number().positive(),
            notes: note,
          })
        )
        .min(1),
    })
    .superRefine((d, ctx) => {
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

/** API payload for the quote terms (deposit blank = null → the platform default applies). */
export function quoteTermsPayload(d) {
  const pickup = d.deliveryScope === 'WarehousePickup'
  return {
    depositPercent: isBlank(d.depositPercent) ? null : Number(d.depositPercent),
    deliveryScope: d.deliveryScope,
    deliveryGovernorateCodes: d.deliveryScope === 'SelectedGovernorates' ? d.deliveryGovernorateCodes || [] : [],
    deliveryCost: pickup ? 0 : Number(d.deliveryCost),
    // kept for older readers: "included" = delivered at no extra cost
    shippingIncluded: !pickup && Number(d.deliveryCost) === 0,
  }
}
