// Per-item quote helpers: the available quantity and the "I have an alternative" values.
import { UNSURE } from '../../components/rfq/wizard/rfqWizard'

export const isBlankValue = (v) => v === undefined || v === null || String(v).trim() === ''

/** Alternative values that really differ from what the buyer asked for (blank and "not sure" never count). */
export function changedAltValues(altValues, buyerValues) {
  const out = {}
  Object.entries(altValues || {}).forEach(([key, raw]) => {
    const value = isBlankValue(raw) ? '' : String(raw).trim()
    if (!value || value === UNSURE) return
    if (value === String(buyerValues?.[key] ?? '').trim()) return
    out[key] = value
  })
  return out
}

/** Form defaults for one quote line, from the RFQ item (and the earlier quote line when revising). */
export function quoteItemDefaults(rfqItem, offerItem) {
  const alt = offerItem?.isAlternative ? offerItem.alternativeSpecValues || {} : null
  return {
    rfqItemId: rfqItem.id,
    unitPrice: offerItem?.unitPrice ?? rfqItem.targetPricePerUnit ?? '',
    offeredQuantity: offerItem?.offeredQuantity ?? rfqItem.quantity,
    requestedQuantity: rfqItem.quantity,
    notes: offerItem?.notes ?? '',
    isAlternative: Boolean(alt),
    // starts from the buyer's values so the supplier only edits what differs
    altValues: { ...(rfqItem.specValues || {}), ...(alt || {}) },
    altOther: {},
    buyerValues: rfqItem.specValues || {},
  }
}

/** API line: the alternative values are sent only when the supplier switched "I have an alternative" on. */
export function quoteItemPayload(it) {
  const alt = it.isAlternative ? changedAltValues(it.altValues, it.buyerValues) : null
  return {
    rfqItemId: it.rfqItemId,
    unitPrice: Number(it.unitPrice),
    offeredQuantity: Number(it.offeredQuantity),
    notes: it.notes?.trim() || undefined,
    ...(alt && Object.keys(alt).length ? { isAlternative: true, alternativeSpecValues: alt } : {}),
  }
}
