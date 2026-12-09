import { CheckCircle, AlertTriangle } from 'lucide-react'
import { useTranslation } from '../../hooks/useTranslation'
import { ORDER_FLOW, orderStatusLabel, orderEventLabel } from '../../utils/orderStatus'
import { formatDateTime } from '../../utils/format'
import OrderStatusBadge from './OrderStatusBadge'

/** Status steps + purchase-order confirmations + history (who/when) for one order. */
export default function OrderTimeline({ deal }) {
  const { t, language, isRtl } = useTranslation()
  const current = ORDER_FLOW.indexOf(deal.status)
  const offPath = !ORDER_FLOW.includes(deal.status)
  const history = Array.isArray(deal.statusHistory) ? [...deal.statusHistory].reverse() : []

  return (
    <div className="space-y-5" dir={isRtl ? 'rtl' : 'ltr'}>
      <ol className="flex items-center gap-2 flex-wrap" aria-label={t('order.timeline.steps')}>
        {ORDER_FLOW.map((status, index) => {
          const isCurrent = deal.status === status
          const isPast = current >= 0 && index < current
          return (
            <li key={status} className="flex items-center gap-2">
              <span
                aria-current={isCurrent ? 'step' : undefined}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-full text-xs font-medium ${
                  isCurrent ? 'bg-[#06245B] text-white' : isPast ? 'bg-[#D1FAE5] text-[#059669]' : 'bg-[#F4F7FB] text-[#94A3B8]'
                }`}
              >
                {isPast && <CheckCircle size={12} />}
                {orderStatusLabel(status, language)}
              </span>
              {index < ORDER_FLOW.length - 1 && <span className="text-[#CBD5E1] text-xs">{isRtl ? '←' : '→'}</span>}
            </li>
          )
        })}
        {offPath && (
          <li>
            <span className="inline-flex items-center gap-1">
              {deal.status === 'Disputed' && <AlertTriangle size={12} className="text-red-600" />}
              <OrderStatusBadge status={deal.status} source={deal.dealSource} />
            </span>
          </li>
        )}
      </ol>

      {deal.status === 'Confirmed' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[
            { key: 'buyer', name: deal.buyerCompanyName, confirmed: deal.confirmedByBuyer },
            { key: 'supplier', name: deal.supplierCompanyName, confirmed: deal.confirmedBySupplier },
          ].map((party) => (
            <div key={party.key} className={`p-3 rounded-lg ${party.confirmed ? 'bg-[#D1FAE5]' : 'bg-[#FEF3C7]'}`}>
              <div className="font-medium text-sm text-[#1E293B]">
                {t(`order.party.${party.key}`)}: {party.name || '—'}
              </div>
              <div className={`text-xs mt-1 ${party.confirmed ? 'text-[#059669]' : 'text-[#D97706]'}`}>
                {party.confirmed ? t('order.po.confirmed') : t('order.po.pending')}
              </div>
            </div>
          ))}
        </div>
      )}

      {history.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold text-[#64748B] mb-2">{t('order.timeline.history')}</h3>
          <ul className="space-y-2">
            {history.map((h, i) => (
              <li key={`${h.changedAtUtc}-${i}`} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#475569]">
                <span className="font-mono text-[#94A3B8]" dir="ltr">{formatDateTime(h.changedAtUtc, language)}</span>
                <OrderStatusBadge status={h.toStatus} source={deal.dealSource} />
                <span>{t(`order.actor.${h.actor}`)}</span>
                {orderEventLabel(h.note, language) && <span className="text-[#64748B]">· {orderEventLabel(h.note, language)}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
