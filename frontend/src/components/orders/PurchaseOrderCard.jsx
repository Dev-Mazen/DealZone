import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { FileText, Download, Lock } from 'lucide-react'
import { dealService } from '../../shared/api/services/dealService'
import { translateErrorCodes } from '../../shared/api/axios'
import { useTranslation } from '../../hooks/useTranslation'
import { useToast } from '../../hooks/useToast'
import { formatCurrency, formatDateTime } from '../../utils/format'
import { paymentPlanText } from '../../utils/paymentPlan'
import Card, { CardHeader } from '../ui/Card'
import Button from '../ui/Button'
import Badge from '../ui/Badge'

/** The numbered purchase order (DZ-0001…) with its PDF in Arabic or English. */
export default function PurchaseOrderCard({ dealId, enabled = true }) {
  const { t, language, isRtl } = useTranslation()
  const toast = useToast()
  const [downloading, setDownloading] = useState(null)

  const { data: po, error } = useQuery({
    queryKey: ['deals', dealId, 'purchase-order'],
    queryFn: () => dealService.getPurchaseOrder(dealId),
    enabled: Boolean(dealId) && enabled,
    retry: false,
  })

  const download = async (lang) => {
    setDownloading(lang)
    try {
      const blob = await dealService.downloadPurchaseOrderPdf(dealId, lang)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${po.number}${lang === 'ar' ? '-ar' : '-en'}.pdf`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (err) {
      toast.error(translateErrorCodes(err?.problem, language) || err?.message || t('order.toast.actionFailed'))
    } finally {
      setDownloading(null)
    }
  }

  if (error || !po) return null

  return (
    <Card>
      <CardHeader title={t('po.card.title')} />
      <div className="space-y-3" dir={isRtl ? 'rtl' : 'ltr'}>
        <div className="flex flex-wrap items-center gap-3">
          <FileText size={18} className="text-[#1266D6]" />
          <span className="text-lg font-bold text-[#06245B]" dir="ltr">{po.number}</span>
          {po.locked ? (
            <Badge variant="success"><Lock size={12} className="inline me-1" />{t('po.card.locked')}</Badge>
          ) : (
            <Badge variant="warning">{t('po.card.awaitingConfirmations')}</Badge>
          )}
        </div>
        <dl className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-sm">
          <div><dt className="text-xs text-[#64748B]">{t('po.card.issued')}</dt><dd dir="ltr" className="text-start">{formatDateTime(po.issuedAtUtc, language)}</dd></div>
          <div><dt className="text-xs text-[#64748B]">{t('po.card.total')}</dt><dd className="font-semibold">{formatCurrency(po.terms.total, language)}</dd></div>
          <div><dt className="text-xs text-[#64748B]">{t('po.card.deposit', { percent: po.terms.depositPercent })}</dt><dd>{formatCurrency(po.terms.depositAmount, language)}</dd></div>
        </dl>
        {paymentPlanText({ depositPercent: po.terms.depositPercent, balanceDueDays: po.terms.balanceDueDays }, t, language) && (
          <p className="text-sm text-[#06245B]" data-testid="po-payment-plan">
            <span className="text-xs text-[#64748B]">{t('payPlan.line')}: </span>
            {paymentPlanText({ depositPercent: po.terms.depositPercent, balanceDueDays: po.terms.balanceDueDays }, t, language)}
          </p>
        )}
        {!po.contactVisible && <p className="text-xs text-[#64748B]">{t('po.card.contactHidden')}</p>}
        <p className="text-xs text-[#64748B]">{t(po.locked ? 'po.card.lockedHint' : 'po.card.confirmHint')}</p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" icon={<Download size={14} />} loading={downloading === 'ar'} onClick={() => download('ar')}>
            {t('po.card.downloadAr')}
          </Button>
          <Button size="sm" variant="outline" icon={<Download size={14} />} loading={downloading === 'en'} onClick={() => download('en')}>
            {t('po.card.downloadEn')}
          </Button>
        </div>
        {po.previousNumbers?.length > 0 && (
          <p className="text-xs text-[#64748B]">
            {t('po.card.replaced', { numbers: po.previousNumbers.map((p) => p.number).join(t('common.listSeparator')) })}
          </p>
        )}
      </div>
    </Card>
  )
}
