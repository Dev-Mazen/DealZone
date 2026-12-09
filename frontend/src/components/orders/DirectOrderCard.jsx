import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { CheckCircle, Clock, Tag, XCircle } from 'lucide-react'
import { catalogService } from '../../shared/api/services/catalogService'
import { useTranslation } from '../../hooks/useTranslation'
import { useToast } from '../../hooks/useToast'
import { formatCurrency } from '../../utils/format'
import { negotiationNoteError, NEGOTIATION_NOTE_MAX } from '../../shared/validation/negotiationNote'
import Card, { CardHeader } from '../ui/Card'
import Button from '../ui/Button'

const PRICE_RE = /^\d+(\.\d{1,2})?$/

/**
 * Item 12: a direct order waits for the supplier to confirm price, availability and quantity (AwaitingQuotes),
 * or for the buyer to accept the supplier's new price (QuotesReceived). Then the normal PO flow continues.
 * The API enforces who may do what; this card only shows the matching buttons.
 */
export default function DirectOrderCard({ deal, viewer, canAct, onChanged }) {
  const { t, language } = useTranslation()
  const toast = useToast()
  const [mode, setMode] = useState(null) // 'price' | 'decline' | null
  const [price, setPrice] = useState('')
  const [text, setText] = useState('')
  const [error, setError] = useState(null)

  const run = useMutation({
    mutationFn: ({ call }) => call(),
    onSuccess: (_, { doneKey }) => {
      setMode(null)
      setPrice('')
      setText('')
      setError(null)
      toast.success(t(doneKey))
      onChanged?.()
    },
    onError: (err) => setError(err?.message || t('directOrder.failed')),
  })

  const order = deal?.directOrder
  if (deal?.dealSource !== 'DirectPurchase' || !order) return null
  const awaitingSupplier = deal.status === 'AwaitingQuotes'
  const awaitingBuyer = deal.status === 'QuotesReceived'
  const priceChanged = Number(order.unitPrice) !== Number(order.listedUnitPrice)
  if (!awaitingSupplier && !awaitingBuyer && !priceChanged && !order.supplierNote) return null

  const money = (v) => formatCurrency(v, language)
  const act = (doneKey, call) => {
    setError(null)
    run.mutate({ call, doneKey })
  }

  const submitPrice = () => {
    const v = price.trim()
    if (!PRICE_RE.test(v) || Number(v) <= 0) return setError(t('directOrder.priceInvalid'))
    const noteErr = negotiationNoteError(text)
    if (noteErr) return setError(t(noteErr))
    act('directOrder.priceSent', () => catalogService.respondToOrder(deal.id, { unitPrice: Number(v), note: text.trim() }))
  }
  const submitDecline = () => {
    if (text.trim().length < 3) return setError(t('directOrder.reasonRequired'))
    const noteErr = negotiationNoteError(text)
    if (noteErr) return setError(t(noteErr))
    act('directOrder.cancelled', () => catalogService.declineOrder(deal.id, text.trim()))
  }

  let headline = null
  if (awaitingSupplier) headline = viewer === 'supplier' ? t('directOrder.supplier.awaiting') : t('directOrder.buyer.awaiting')
  else if (awaitingBuyer) headline = viewer === 'buyer' ? t('directOrder.buyer.newPrice') : t('directOrder.supplier.waitingBuyer')

  return (
    <Card>
      <CardHeader title={t('directOrder.title')} />
      <div className="space-y-3 text-sm" data-testid="direct-order-card">
        {headline && (
          <p className="flex items-start gap-2 rounded-lg bg-[#EAF4FF] p-3 text-[#06245B]">
            <Clock size={16} className="mt-0.5 shrink-0" />
            {headline}
          </p>
        )}

        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <dt className="text-xs text-[#64748B]">{t('directOrder.quantity')}</dt>
            <dd className="font-medium" dir="ltr">{order.quantity}</dd>
          </div>
          <div>
            <dt className="text-xs text-[#64748B]">{t('directOrder.listedPrice')}</dt>
            <dd className={`font-medium ${priceChanged ? 'line-through text-[#94A3B8]' : ''}`}>{money(order.listedUnitPrice)}</dd>
          </div>
          {priceChanged && (
            <div>
              <dt className="text-xs text-[#64748B]">{t('directOrder.supplierPrice')}</dt>
              <dd className="font-semibold text-[#B45309]">{money(order.unitPrice)}</dd>
            </div>
          )}
          <div>
            <dt className="text-xs text-[#64748B]">{t('directOrder.total')}</dt>
            <dd className="font-semibold text-[#06245B]">{money(order.totalPrice)}</dd>
          </div>
        </dl>

        {order.supplierNote && (
          <p className="text-[#475569]">
            <span className="text-xs text-[#64748B]">{t('directOrder.supplierNote')}: </span>
            {order.supplierNote}
          </p>
        )}

        {canAct && viewer === 'supplier' && awaitingSupplier && mode === null && (
          <div className="flex flex-wrap gap-2 pt-1">
            <Button size="sm" variant="primary" icon={<CheckCircle size={14} />} loading={run.isPending}
              onClick={() => act('directOrder.confirmed', () => catalogService.respondToOrder(deal.id))}>
              {t('directOrder.supplier.confirm')}
            </Button>
            <Button size="sm" variant="outline" icon={<Tag size={14} />} onClick={() => setMode('price')}>
              {t('directOrder.supplier.changePrice')}
            </Button>
            <Button size="sm" variant="ghost" icon={<XCircle size={14} />} onClick={() => setMode('decline')}>
              {t('directOrder.supplier.decline')}
            </Button>
          </div>
        )}

        {canAct && viewer === 'buyer' && awaitingBuyer && mode === null && (
          <div className="flex flex-wrap gap-2 pt-1">
            <Button size="sm" variant="primary" icon={<CheckCircle size={14} />} loading={run.isPending}
              onClick={() => act('directOrder.accepted', () => catalogService.acceptOrderPrice(deal.id))}>
              {t('directOrder.buyer.accept')}
            </Button>
            <Button size="sm" variant="ghost" icon={<XCircle size={14} />} onClick={() => setMode('decline')}>
              {t('directOrder.buyer.reject')}
            </Button>
          </div>
        )}

        {canAct && viewer === 'buyer' && awaitingSupplier && mode === null && (
          <Button size="sm" variant="ghost" icon={<XCircle size={14} />} onClick={() => setMode('decline')}>
            {t('directOrder.buyer.withdraw')}
          </Button>
        )}

        {mode === 'price' && (
          <div className="space-y-2 rounded-lg border border-slate-200 p-3">
            <label htmlFor="do-price" className="block text-xs font-medium text-[#1E293B]">{t('directOrder.newPriceLabel')}</label>
            <input id="do-price" type="number" inputMode="decimal" step="0.01" min="0.01" dir="ltr" value={price}
              onChange={(e) => setPrice(e.target.value)} className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm" />
            <label htmlFor="do-note" className="block text-xs font-medium text-[#1E293B]">{t('directOrder.noteLabel')}</label>
            <textarea id="do-note" rows={2} maxLength={NEGOTIATION_NOTE_MAX} value={text} onChange={(e) => setText(e.target.value)}
              className="w-full p-2 rounded-lg border border-slate-300 text-sm" />
            <p className="text-xs text-[#64748B]">{t('negotiation.note.help')}</p>
            <div className="flex gap-2">
              <Button size="sm" variant="primary" loading={run.isPending} onClick={submitPrice}>{t('directOrder.sendPrice')}</Button>
              <Button size="sm" variant="ghost" onClick={() => { setMode(null); setError(null) }}>{t('common.cancel')}</Button>
            </div>
          </div>
        )}

        {mode === 'decline' && (
          <div className="space-y-2 rounded-lg border border-slate-200 p-3">
            <label htmlFor="do-reason" className="block text-xs font-medium text-[#1E293B]">{t('directOrder.reasonLabel')}</label>
            <textarea id="do-reason" rows={2} maxLength={NEGOTIATION_NOTE_MAX} value={text} onChange={(e) => setText(e.target.value)}
              className="w-full p-2 rounded-lg border border-slate-300 text-sm" />
            <div className="flex gap-2">
              <Button size="sm" variant="danger" loading={run.isPending} onClick={submitDecline}>{t('directOrder.confirmCancel')}</Button>
              <Button size="sm" variant="ghost" onClick={() => { setMode(null); setError(null) }}>{t('common.back')}</Button>
            </div>
          </div>
        )}

        {error && <p role="alert" className="text-xs text-[#EF4444]">{error}</p>}
      </div>
    </Card>
  )
}
