import { useTranslation } from '../../hooks/useTranslation'
import { formatCurrency } from '../../utils/format'
import { paymentPlanText } from '../../utils/paymentPlan'

/** Item 13: read-only quote terms (deposit, delivery scope + governorates, delivery cost). */
export default function QuoteTermsSummary({ terms, className = '' }) {
  const { t, language } = useTranslation()
  const isAr = language === 'ar'
  if (!terms) return null

  const scope = terms.deliveryScope
  const govNames = (terms.deliveryGovernorates || []).map((g) => (isAr ? g.nameAr : g.nameEn)).join(t('common.listSeparator'))
  const deposit = terms.effectiveDepositPercent
  // new quotes carry a structured plan; older ones only had a deposit % (or the platform default)
  const depositText =
    terms.depositPercent != null
      ? paymentPlanText({ depositPercent: terms.depositPercent, balanceDueDays: terms.balanceDueDays }, t, language)
      : deposit == null
        ? '—'
        : t('quote.summary.depositDefault', { value: deposit })

  let deliveryText = t('quote.summary.scopeUnknown')
  if (scope === 'SelectedGovernorates') deliveryText = govNames || t('quote.deliveryScope.SelectedGovernorates')
  else if (scope) deliveryText = t(`quote.deliveryScope.${scope}`)

  let costText = '—'
  if (scope === 'WarehousePickup') costText = t('quote.summary.noDeliveryCost')
  else if (scope && Number(terms.deliveryCost) === 0) costText = t('quote.summary.deliveryIncluded')
  else if (scope) costText = formatCurrency(terms.deliveryCost, language)

  return (
    <dl className={`grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm ${className}`} data-testid="quote-terms-summary">
      <div>
        <dt className="text-[#64748B] text-xs mb-0.5">{t('payPlan.title')}</dt>
        <dd className="font-medium text-[#1E293B]" dir="auto">{depositText}</dd>
      </div>
      <div>
        <dt className="text-[#64748B] text-xs mb-0.5">{t('quote.summary.deliversTo')}</dt>
        <dd className="font-medium text-[#1E293B]">{deliveryText}</dd>
      </div>
      <div>
        <dt className="text-[#64748B] text-xs mb-0.5">{t('quote.summary.deliveryCost')}</dt>
        <dd className="font-medium text-[#1E293B]">{costText}</dd>
      </div>
    </dl>
  )
}

/** Clear warning when the quote does not deliver to the buyer's governorate (or is pickup only). */
export function DeliveryWarning({ terms }) {
  const { t } = useTranslation()
  if (!terms || terms.deliversToBuyer !== false) return null
  return (
    <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
      {t(terms.deliveryScope === 'WarehousePickup' ? 'quote.warn.buyerPickup' : 'quote.warn.buyerNotCovered')}
    </div>
  )
}
