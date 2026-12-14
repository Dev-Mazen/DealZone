import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Upload, CheckCircle, XCircle, Download, Info } from 'lucide-react'
import { dealService } from '../../shared/api/services/dealService'
import { translateErrorCodes } from '../../shared/api/axios'
import { useTranslation } from '../../hooks/useTranslation'
import { useToast } from '../../hooks/useToast'
import { formatCurrency, formatDateTime } from '../../utils/format'
import { paymentPlanText } from '../../utils/paymentPlan'
import Card, { CardHeader } from '../ui/Card'
import Button from '../ui/Button'
import Badge from '../ui/Badge'
import Input from '../ui/Input'
import Select from '../ui/Select'
import Modal from '../ui/Modal'
import DemoFillButton from '../common/DemoAutofill'

export const PAYMENT_METHODS = ['InstaPay', 'BankTransfer', 'Cheque', 'Cash', 'Other']
const ACCEPT = 'image/jpeg,image/png,application/pdf,.jpg,.jpeg,.png,.pdf'
const ALLOWED_EXT = /\.(jpe?g|png|pdf)$/i
const RECEIPT_VARIANT = { Pending: 'warning', Confirmed: 'success', NotReceived: 'error' }

/** True when the amount is above the InstaPay per-transaction limit: show the helper text (never block). */
export function exceedsInstaPayLimit(amount, limit) {
  const n = Number(amount)
  return Number.isFinite(n) && Number(limit) > 0 && n > Number(limit)
}

/**
 * Deposit / balance receipts of one order. The buyer uploads, the supplier confirms or marks "not received".
 * Information only: DealZone never processes or holds money.
 */
export default function PaymentReceiptsCard({ dealId, onChanged }) {
  const { t, language, isRtl } = useTranslation()
  const toast = useToast()
  const queryClient = useQueryClient()
  const [form, setForm] = useState({ amount: '', method: 'InstaPay', reference: '', file: null })
  const [formError, setFormError] = useState(null)
  const [rejecting, setRejecting] = useState(null)
  const [reason, setReason] = useState('')

  const paymentsQuery = useQuery({
    queryKey: ['deals', dealId, 'payments'],
    queryFn: () => dealService.getPayments(dealId),
    enabled: Boolean(dealId),
  })
  const p = paymentsQuery.data

  const errorText = (err) => translateErrorCodes(err?.problem, language) || err?.message || t('order.toast.actionFailed')

  const afterChange = async (message) => {
    toast.success(message)
    await queryClient.invalidateQueries({ queryKey: ['deals', dealId] })
    onChanged?.()
  }

  const uploadMutation = useMutation({
    mutationFn: (payload) => dealService.uploadReceipt(dealId, payload),
    onSuccess: async () => {
      setForm({ amount: '', method: 'InstaPay', reference: '', file: null })
      await afterChange(t('payments.toast.uploaded'))
    },
    onError: (err) => toast.error(errorText(err)),
  })

  const confirmMutation = useMutation({
    mutationFn: (receiptId) => dealService.confirmReceipt(dealId, receiptId),
    onSuccess: () => afterChange(t('payments.toast.confirmed')),
    onError: (err) => toast.error(errorText(err)),
  })

  const notReceivedMutation = useMutation({
    mutationFn: ({ receiptId, text }) => dealService.markReceiptNotReceived(dealId, receiptId, text),
    onSuccess: async () => {
      setRejecting(null)
      setReason('')
      await afterChange(t('payments.toast.notReceived'))
    },
    onError: (err) => toast.error(errorText(err)),
  })

  const download = async (receipt) => {
    try {
      const blob = await dealService.downloadReceipt(dealId, receipt.id)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = receipt.fileName
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (err) {
      toast.error(errorText(err))
    }
  }

  if (!p) return null

  const expectedNext = p.nextReceiptKind === 'Balance' ? p.expectedBalance : p.expectedDeposit
  const amountValue = form.amount === '' ? expectedNext : form.amount
  const showInstaPayHint = exceedsInstaPayLimit(amountValue, p.instaPayPerTransactionLimit)
  const money = (n) => formatCurrency(n, language)
  const pending = p.receipts.find((r) => r.status === 'Pending' && r.kind === p.nextReceiptKind)

  const submit = (e) => {
    e.preventDefault()
    setFormError(null)
    const file = form.file
    if (!file) return setFormError(t('receipt.fileRequired'))
    if (!ALLOWED_EXT.test(file.name)) return setFormError(t('receipt.fileType'))
    if (file.size > p.maxReceiptSizeBytes) return setFormError(t('receipt.fileTooLarge'))
    const amount = Number(amountValue)
    if (!(amount > 0) || amount > p.total) return setFormError(t('receipt.amountInvalid'))
    uploadMutation.mutate({
      kind: p.nextReceiptKind, amount: String(amountValue), method: form.method, transactionReference: form.reference, file,
    })
  }

  return (
    <Card>
      <CardHeader title={t('payments.title')} />
      <div className="space-y-4" dir={isRtl ? 'rtl' : 'ltr'}>
        <p className="text-xs text-[#64748B] flex items-start gap-1.5">
          <Info size={14} className="shrink-0 mt-0.5" />
          {t('payments.noHolding')}
        </p>

        {paymentPlanText({ depositPercent: p.depositPercent, balanceDueDays: p.balanceDueDays }, t, language) && (
          <p className="text-sm text-[#06245B]" data-testid="payments-plan">
            <span className="text-xs text-[#64748B]">{t('payPlan.line')}: </span>
            {paymentPlanText({ depositPercent: p.depositPercent, balanceDueDays: p.balanceDueDays }, t, language)}
          </p>
        )}

        <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
          <div className="p-3 rounded-lg bg-[#F4F7FB]">
            <dt className="text-xs text-[#64748B]">{t('payments.total')}</dt>
            <dd className="font-bold text-[#06245B]">{money(p.total)}</dd>
          </div>
          <div className="p-3 rounded-lg bg-[#F4F7FB]">
            <dt className="text-xs text-[#64748B]">{t('payments.deposit', { percent: p.depositPercent })}</dt>
            <dd className="font-bold text-[#06245B]">{money(p.expectedDeposit)}</dd>
          </div>
          <div className="p-3 rounded-lg bg-[#F4F7FB]">
            <dt className="text-xs text-[#64748B]">{t('payments.balance')}</dt>
            <dd className="font-bold text-[#06245B]">{money(p.expectedBalance)}</dd>
          </div>
        </dl>

        {p.receipts.length > 0 && (
          <ul className="space-y-2" aria-label={t('payments.receipts')}>
            {p.receipts.map((r) => (
              <li key={r.id} className="p-3 rounded-lg border border-[#E2E8F0] text-sm space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{t(`payments.kind.${r.kind}`)}</span>
                  <Badge variant={RECEIPT_VARIANT[r.status] ?? 'navy'}>{t(`payments.status.${r.status}`)}</Badge>
                  <span className="text-[#475569]">{money(r.amount)}</span>
                  {r.amount !== r.expectedAmount && (
                    <span className="text-xs text-amber-700">{t('payments.expected', { amount: money(r.expectedAmount) })}</span>
                  )}
                </div>
                <div className="text-xs text-[#64748B] flex flex-wrap gap-x-3">
                  <span>{t(`payments.method.${r.method}`)}</span>
                  {r.transactionReference && <span dir="ltr">#{r.transactionReference}</span>}
                  <span dir="ltr">{formatDateTime(r.uploadedAtUtc, language)}</span>
                </div>
                {r.notReceivedReason && (
                  <p className="text-xs text-red-700">{t('payments.reason')}: {r.notReceivedReason}</p>
                )}
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button variant="outline" size="sm" icon={<Download size={14} />} onClick={() => download(r)}>
                    {t('payments.download')}
                  </Button>
                  {p.canReviewReceipt && pending?.id === r.id && (
                    <>
                      <Button size="sm" icon={<CheckCircle size={14} />} loading={confirmMutation.isPending}
                        onClick={() => confirmMutation.mutate(r.id)}>
                        {t(r.kind === 'Deposit' ? 'payments.action.confirmDeposit' : 'payments.action.confirmBalance')}
                      </Button>
                      <Button variant="outline" size="sm" icon={<XCircle size={14} />} onClick={() => setRejecting(r)}>
                        {t('payments.action.notReceived')}
                      </Button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}

        {pending && !p.canReviewReceipt && (
          <p className="text-xs text-[#64748B]">{t('payments.waitingSupplier')}</p>
        )}

        {p.canUploadReceipt && (
          <form onSubmit={submit} className="space-y-3 p-3 rounded-lg bg-[#EAF4FF]" noValidate>
            <DemoFillButton />
            <h3 className="text-sm font-semibold text-[#06245B]">
              {t(p.nextReceiptKind === 'Balance' ? 'payments.upload.balance' : 'payments.upload.deposit')}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label={t('payments.field.amount')}
                type="number" inputMode="decimal" min="0" step="0.01" dir="ltr"
                value={amountValue}
                onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
                hint={t('payments.expected', { amount: money(expectedNext) })}
              />
              <Select
                label={t('payments.field.method')}
                value={form.method}
                onChange={(e) => setForm((f) => ({ ...f, method: e.target.value }))}
                options={PAYMENT_METHODS.map((m) => ({ value: m, label: t(`payments.method.${m}`) }))}
              />
              <Input
                label={t('payments.field.reference')}
                value={form.reference}
                maxLength={64}
                dir="ltr"
                onChange={(e) => setForm((f) => ({ ...f, reference: e.target.value }))}
                hint={t('payments.field.referenceHint')}
              />
              <div className="flex flex-col gap-1">
                <label htmlFor="receipt-file" className="text-sm font-medium text-[#1E293B]">{t('payments.field.file')}</label>
                <input id="receipt-file" type="file" accept={ACCEPT} className="text-sm"
                  onChange={(e) => setForm((f) => ({ ...f, file: e.target.files?.[0] ?? null }))} />
                <p className="text-xs text-[#64748B]">{t('payments.field.fileHint')}</p>
              </div>
            </div>
            {showInstaPayHint && (
              <p role="note" className="text-xs text-amber-800 bg-amber-50 rounded p-2">
                {t('payments.instaPayHint', {
                  perTx: money(p.instaPayPerTransactionLimit),
                  perDay: money(p.instaPayDailyLimit),
                })}
              </p>
            )}
            {formError && <p role="alert" className="text-xs text-red-700">{formError}</p>}
            <Button type="submit" size="sm" icon={<Upload size={14} />} loading={uploadMutation.isPending}>
              {t('payments.action.upload')}
            </Button>
          </form>
        )}
      </div>

      <Modal isOpen={Boolean(rejecting)} onClose={() => !notReceivedMutation.isPending && setRejecting(null)}
        title={t('payments.action.notReceived')}>
        <label htmlFor="not-received-reason" className="text-sm font-medium text-[#1E293B]">{t('payments.reason')}</label>
        <textarea id="not-received-reason" className="w-full mt-1 rounded-lg border border-[#CBD5E1] p-2 text-sm" rows={3}
          maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
        <div className="flex justify-end gap-3 mt-4">
          <Button variant="outline" onClick={() => setRejecting(null)} disabled={notReceivedMutation.isPending}>{t('common.back')}</Button>
          <Button variant="danger" loading={notReceivedMutation.isPending} disabled={reason.trim().length < 5}
            onClick={() => notReceivedMutation.mutate({ receiptId: rejecting.id, text: reason.trim() })}>
            {t('common.confirm')}
          </Button>
        </div>
      </Modal>
    </Card>
  )
}
