import { Fragment, useState } from 'react'
import { invoicesText } from '../company/SupplierProfileFacts'
import { Link } from 'react-router-dom'
import { ChevronDown, ChevronUp, ShieldCheck, Star } from 'lucide-react'
import { useTranslation } from '../../hooks/useTranslation'
import { useGovernorates } from '../../hooks/useGovernorates'
import { formatDate, formatDateTime, formatCurrency } from '../../utils/format'
import { statusMeta } from '../../utils/statusLabels'
import Button from '../ui/Button'
import Badge from '../ui/Badge'
import { SpecValuesList } from '../rfq/SpecFields'
import QuoteTermsSummary, { DeliveryWarning } from './QuoteTermsSummary'

export const ACTIONABLE_OFFER_STATUSES = ['Submitted', 'UnderReview']

function Field({ label, children }) {
  return (
    <div>
      <p className="text-[#64748B] text-xs mb-0.5">{label}</p>
      <div className="font-medium text-[#1E293B]">{children}</div>
    </div>
  )
}

/**
 * Item 13 comparison card: price, delivery, deposit, MOQ, verification, rating, area, completed deals,
 * and where the quote delivers. Company name only; contact details stay hidden until the PO is confirmed.
 */
export default function OfferComparisonCard({ offer, onAccept, onReject, canAccept, extra = null }) {
  const { t, language } = useTranslation()
  const isAr = language === 'ar'
  const { label: govLabel } = useGovernorates(isAr)
  const [expanded, setExpanded] = useState(false)
  const items = offer.items || []
  const hasAlternative = items.some((i) => i.isAlternative)
  const isPartial = (i) => i.requestedQuantity != null && Number(i.offeredQuantity) < Number(i.requestedQuantity)
  const hasPartial = items.some(isPartial)
  const terms = offer.terms
  const s = offer.supplier
  const meta = statusMeta('offer', offer.status, isAr)
  const area = [s?.city ?? offer.supplierCity, govLabel(s?.governorate ?? offer.supplierGovernorate)].filter(Boolean).join(t('common.listSeparator'))
  const verification = !s?.isVerified
    ? t('quote.compare.notVerified')
    : s.verificationLevel
      ? t(`verification.level.${s.verificationLevel}`)
      : t('quote.compare.verified')

  return (
    <div className="bg-white rounded-xl border border-[rgba(6,36,91,0.08)] p-5" data-testid="offer-card">
      <div className="flex items-start justify-between gap-3 mb-3">
        <div>
          <span className="text-xs font-mono text-[#64748B]" dir="ltr">{offer.offerNumber}</span>
          <Link
            to={`/suppliers/${offer.supplierCompanyId}`}
            className="font-semibold text-[#06245B] hover:text-[#1266D6] hover:underline mt-0.5 block"
          >
            {offer.supplierCompanyName}
          </Link>
          <p className="text-xs text-[#64748B]">
            {area}
            {offer.revisionNumber > 1 && (
              <span className="ms-2 bg-[#EAF4FF] text-[#1266D6] px-1.5 py-0.5 rounded text-xs font-medium">
                {t('quote.compare.revision', { n: offer.revisionNumber })}
              </span>
            )}
          </p>
        </div>
        <Badge variant={meta.variant}>{meta.label}</Badge>
      </div>

      {(hasAlternative || hasPartial) && (
        <div className="flex flex-wrap gap-2 mb-3" data-testid="offer-flags">
          {hasAlternative && (
            <span className="inline-flex items-center rounded-full bg-amber-100 text-amber-900 border border-amber-300 px-2.5 py-1 text-xs font-semibold" data-testid="alt-badge">
              {t('quote.compare.hasAlternative')}
            </span>
          )}
          {hasPartial && (
            <span className="inline-flex items-center rounded-full bg-[#EAF4FF] text-[#06245B] border border-[#1266D6]/30 px-2.5 py-1 text-xs font-semibold" data-testid="partial-badge">
              {t('quote.compare.partial')}
            </span>
          )}
        </div>
      )}

      <DeliveryWarning terms={terms} />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm my-3">
        <Field label={t('quote.compare.total')}>
          <span className="font-bold text-[#06245B] text-base">{formatCurrency(terms?.grandTotal ?? offer.totalAmount, language)}</span>
          {terms?.deliveryCost > 0 && (
            <span className="block text-xs text-[#64748B] font-normal">
              {t('quote.compare.itemsPlusDelivery', { items: formatCurrency(terms.itemsTotal, language), delivery: formatCurrency(terms.deliveryCost, language) })}
            </span>
          )}
        </Field>
        <Field label={t('quote.leadTime.label')}>{t('quote.days', { count: offer.deliveryLeadTimeDays })}</Field>
        <Field label={t('quote.compare.verification')}>
          <span className={`inline-flex items-center gap-1 ${s?.isVerified ? 'text-[#047857]' : 'text-[#64748B]'}`}>
            {s?.isVerified && <ShieldCheck size={14} />}
            {verification}
          </span>
        </Field>
        <Field label={t('quote.compare.rating')}>
          {s?.reviewCount > 0 ? (
            <span className="inline-flex items-center gap-1">
              <Star size={14} className="text-amber-500" />
              <span dir="ltr">{s.averageRating}</span>
              <span className="text-xs text-[#64748B]">({s.reviewCount})</span>
            </span>
          ) : (
            t('quote.compare.noRating')
          )}
        </Field>
        <Field label={t('quote.compare.completedDeals')}>{s ? s.completedDeals : '—'}</Field>
        <Field label={t('quote.compare.moq')}>{s?.minOrderQuantity || t('quote.compare.notStated')}</Field>
        <Field label={t('profile.facts.invoices')}>{invoicesText(t, s?.issuesInvoices, s?.issuesInvoicesSource)}</Field>
        <Field label={t('quote.validity.label')}>{formatDate(offer.validityDateUtc, language)}</Field>
        <Field label={t('quote.compare.submitted')}>{formatDateTime(offer.submittedAtUtc, language)}</Field>
      </div>

      <QuoteTermsSummary terms={terms} className="pt-3 border-t border-[rgba(6,36,91,0.06)]" />

      {offer.paymentTerms && (
        <p className="mt-3 text-sm text-[#475569]">
          <span className="text-xs text-[#64748B]">{t('quote.paymentNote.shown')}: </span>
          {offer.paymentTerms}
        </p>
      )}

      <button
        onClick={() => setExpanded(!expanded)}
        aria-expanded={expanded}
        className="mt-3 flex items-center gap-1.5 text-sm text-[#1266D6] hover:text-[#06245B] transition-colors"
      >
        {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        {expanded ? t('quote.compare.hideItems') : t('quote.compare.showItems', { count: items.length })}
      </button>

      {expanded && (
        <div className="mt-3 border-t border-[rgba(6,36,91,0.06)] pt-3 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-[#64748B] text-xs">
                <th className="text-start pb-2">{t('quote.compare.material')}</th>
                <th className="text-end pb-2">{t('quote.compare.qty')}</th>
                <th className="text-end pb-2">{t('quote.compare.unitPrice')}</th>
                <th className="text-end pb-2">{t('quote.compare.lineTotal')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[rgba(6,36,91,0.04)]">
              {items.map((item) => (
                <Fragment key={item.id}>
                  <tr className="text-[#1E293B]">
                    <td className="py-2">
                      {item.rfqItemMaterialName}
                      {item.isAlternative && (
                        <span className="ms-2 rounded-full bg-amber-100 text-amber-900 px-2 py-0.5 text-xs font-semibold">{t('quote.compare.alternative')}</span>
                      )}
                    </td>
                    <td className="py-2 text-end" dir="ltr">
                      {isPartial(item) ? t('quote.compare.partialOf', { offered: item.offeredQuantity, requested: item.requestedQuantity }) : item.offeredQuantity}
                    </td>
                    <td className="py-2 text-end">{formatCurrency(item.unitPrice, language)}</td>
                    <td className="py-2 text-end font-medium">{formatCurrency(item.totalPrice, language)}</td>
                  </tr>
                  {item.isAlternative && item.alternativeSpecDisplay?.length > 0 && (
                    <tr>
                      <td colSpan={4} className="pb-2">
                        <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2" data-testid="alt-values">
                          <p className="text-xs font-semibold text-amber-900">{t('quote.compare.alternativeValues')}</p>
                          <SpecValuesList display={item.alternativeSpecDisplay} />
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {offer.notes && (
        <div className="mt-3 pt-3 border-t border-[rgba(6,36,91,0.06)]">
          <p className="text-xs text-[#64748B] mb-1">{t('quote.notes.label')}</p>
          <p className="text-sm text-[#475569]">{offer.notes}</p>
        </div>
      )}

      {extra}

      {canAccept && ACTIONABLE_OFFER_STATUSES.includes(offer.status) && (
        <div className="flex flex-wrap gap-2 mt-4 pt-3 border-t border-[rgba(6,36,91,0.06)]">
          <Button variant="primary" size="sm" onClick={onAccept}>
            {t('quote.compare.accept')}
          </Button>
          <Button variant="outline" size="sm" onClick={onReject}>
            {t('quote.compare.reject')}
          </Button>
          <Link to={`/offers/${offer.id}/revisions`}>
            <Button variant="ghost" size="sm">
              {t('quote.compare.revisions')}
            </Button>
          </Link>
        </div>
      )}
    </div>
  )
}
