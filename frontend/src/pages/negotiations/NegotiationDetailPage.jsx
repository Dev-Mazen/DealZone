import { useState } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, ArrowRight, Handshake, Clock, Building2, Calendar, MapPin, AlertCircle } from 'lucide-react'
import { negotiationService } from '../../shared/api/services/negotiationService'
import { useTranslation, getTranslation } from '../../hooks/useTranslation'
import { useUnitLabel } from '../../hooks/useLabels'
import { useFormat } from '../../hooks/useFormat'
import { NEGOTIATION_NOTE_MAX, negotiationNoteError } from '../../shared/validation/negotiationNote'
import { usePermissions } from '../../hooks/usePermissions'
import { useFeatureFlags, FEATURES } from '../../hooks/useFeatureFlags'
import { useToast } from '../../hooks/useToast'
import Button from '../../components/ui/Button'
import Badge from '../../components/ui/Badge'
import Alert from '../../components/ui/Alert'
import Modal from '../../components/ui/Modal'
import { PageSpinner } from '../../components/ui/Spinner'
import { NumberField } from '../../components/ui/FormControls'
import { formatDateTime } from '../../utils/format'

// The API returns BOTH a numeric `status` and a string `statusName`. Always use the name.
const TERMINAL = ['Accepted', 'Rejected', 'Cancelled']

const STATUS_META = {
  PendingSupplierResponse: { key: 'negotiationDetail.status.PendingSupplierResponse', variant: 'warning' },
  CounterofferPendingBuyerResponse: { key: 'negotiationDetail.status.CounterofferPendingBuyerResponse', variant: 'info' },
  Accepted: { key: 'negotiationDetail.status.Accepted', variant: 'success' },
  Rejected: { key: 'negotiationDetail.status.Rejected', variant: 'error' },
  Cancelled: { key: 'negotiationDetail.status.Cancelled', variant: 'navy' },
}

function NoteHint({ text, lang }) {
  const err = negotiationNoteError(text)
  return (
    <p className={`mt-1 text-[11px] ${err ? 'text-red-600' : 'text-slate-500'}`}>
      {getTranslation(err || 'negotiation.note.help', lang)} ({(text || '').length}/{NEGOTIATION_NOTE_MAX})
    </p>
  )
}

function ActionModal({ isOpen, title, onClose, error, isAr, confirmLabel, confirmVariant = 'primary', pending, confirmDisabled, onConfirm, children }) {
  const { t } = useTranslation()
  return (
    <Modal isOpen={isOpen} onClose={pending ? () => {} : onClose} title={title}>
      <div className="space-y-4 text-xs" dir={isAr ? 'rtl' : 'ltr'}>
        {error && <Alert variant="danger">{error}</Alert>}
        {children}
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" size="sm" onClick={onClose} disabled={pending}>
            {t('negotiationDetail.back')}
          </Button>
          <Button variant={confirmVariant} size="sm" loading={pending} disabled={pending || confirmDisabled} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

export default function NegotiationDetailPage() {
  const fmt = useFormat()
  const unitLabel = useUnitLabel()
  const { negotiationId } = useParams()
  const { language, t } = useTranslation()
  const isAr = language === 'ar'
  const navigate = useNavigate()
  const toast = useToast()
  const queryClient = useQueryClient()
  const { isSupplier } = usePermissions()
  // Old negotiations stay readable when the flag is OFF; only the actions are hidden.
  const actionsEnabled = useFeatureFlags().isEnabled(FEATURES.PRODUCT_NEGOTIATION)

  const [actionType, setActionType] = useState(null) // 'counter' | 'accept' | 'reject' | 'cancel'
  const [counterPrice, setCounterPrice] = useState('')
  const [counterQty, setCounterQty] = useState('')
  const [counterNotes, setCounterNotes] = useState('')
  const [rejectReason, setRejectReason] = useState('')
  const [actionError, setActionError] = useState(null)

  const { data: neg, isLoading, error } = useQuery({
    queryKey: ['negotiations', negotiationId],
    queryFn: () => negotiationService.getById(negotiationId),
    enabled: !!negotiationId,
  })

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['negotiations', negotiationId] })
    queryClient.invalidateQueries({ queryKey: ['negotiations', 'mine'] })
  }

  // 409 = the negotiation changed under us: close the dialog, reload, tell the user.
  const onActionError = (fallback) => (err) => {
    const detail = err?.problem?.detail || err?.message || fallback
    if (err?.status === 409) {
      setActionType(null)
      toast.error(t('negotiationDetail.thisNegotiationWasUpdated'))
      invalidate()
    } else {
      setActionError(detail)
    }
  }

  const done = (message, kind = 'success') => {
    toast[kind](message)
    setActionType(null)
    invalidate()
  }

  const counterMutation = useMutation({
    mutationFn: () =>
      // Field names match backend CounterNegotiationRequest DTO: ProposedUnitPrice, Quantity, DeliveryLeadTimeDays, Notes
      negotiationService.counter(negotiationId, {
        proposedUnitPrice: Number(counterPrice),
        quantity: Number(counterQty) || neg?.quantity,
        deliveryLeadTimeDays: neg?.deliveryLeadTimeDays,
        notes: counterNotes.trim() || null,
      }),
    onSuccess: () => done(t('negotiationDetail.counterofferSent')),
    onError: onActionError('Failed to submit counteroffer'),
  })

  const acceptMutation = useMutation({
    mutationFn: () => negotiationService.accept(negotiationId),
    onSuccess: (res) => {
      // Use ONLY dealId. `res.id` is the negotiation's id, not the deal's.
      const dealId = res?.dealId
      done(t('rfqDetail.offerAcceptedAndDeal'))
      if (dealId) navigate(`/deals/${dealId}`)
    },
    onError: onActionError('Failed to accept offer'),
  })

  const rejectMutation = useMutation({
    mutationFn: () => negotiationService.reject(negotiationId, { reason: rejectReason.trim() || null }),
    onSuccess: () => done(t('rfqDetail.offerRejected'), 'info'),
    onError: onActionError('Failed to reject offer'),
  })

  const cancelMutation = useMutation({
    mutationFn: () => negotiationService.cancel(negotiationId),
    onSuccess: () => done(t('negotiationDetail.negotiationCancelled'), 'info'),
    onError: onActionError('Failed to cancel negotiation'),
  })

  if (isLoading) return <PageSpinner />

  if (error || !neg) {
    return (
      <div className="p-8 text-center bg-white rounded-3xl border border-slate-200">
        <AlertCircle size={48} className="mx-auto text-red-500 mb-3" />
        <h2 className="text-xl font-bold text-slate-800">{t('negotiationDetail.negotiationNotFound')}</h2>
        <Button as={Link} to="/negotiations" variant="outline" size="sm" className="mt-4">
          {t('negotiationDetail.backToNegotiations')}
        </Button>
      </div>
    )
  }

  /* ---------- derived state (all from the real API fields) ---------- */
  const statusKey = neg.statusName || String(neg.status)
  const statusInfo = STATUS_META[statusKey] || { key: null, variant: 'navy' }
  const isTerminal = TERMINAL.includes(statusKey)

  // Whose turn: the side that did NOT make the last action.
  const lastWasBuyer = neg.lastActionByCompanyId === neg.buyerCompanyId
  const isMyTurn = !isTerminal && (isSupplier ? lastWasBuyer : !lastWasBuyer)
  const canCancel = !isTerminal && !isSupplier // buyer only

  const price = neg.currentUnitPrice
  const qty = neg.quantity
  const total = neg.currentTotalPrice ?? (price || 0) * (qty || 0)
  const unit = unitLabel(neg.productUnit || neg.unit || '')
  const round = neg.revisions?.length || 1
  const prodName = isAr ? neg.productNameAr || neg.productNameEn : neg.productNameEn || neg.productNameAr

  const busy = counterMutation.isPending || acceptMutation.isPending || rejectMutation.isPending || cancelMutation.isPending
  const open = (type) => {
    setActionError(null)
    setActionType(type)
  }
  const openCounter = () => {
    setCounterPrice(price ?? '')
    setCounterQty(qty ?? '')
    setCounterNotes('')
    open('counter')
  }
  const close = () => setActionType(null)

  const waitingText = isMyTurn
    ? t('negotiationDetail.yourTurnAcceptReject')
    : t('negotiationDetail.waitingForTheOther')

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <Link to="/negotiations" className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1266D6] hover:text-[#06245B] transition-colors">
          {isAr ? <ArrowRight size={14} /> : <ArrowLeft size={14} />}
          <span>{t('negotiationDetail.backToNegotiations')}</span>
        </Link>

        {neg.dealId ? (
          <Button as={Link} to={`/deals/${neg.dealId}`} variant="primary" size="sm" icon={<Handshake size={14} />}>
            {t('negotiationDetail.viewDeal')}
          </Button>
        ) : (
          neg.dealNumber && <span className="text-xs font-mono font-bold text-slate-500">{neg.dealNumber}</span>
        )}
      </div>

      {/* Overview */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/80 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 pb-6 border-b border-slate-100">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <span className="text-xs font-mono font-bold text-slate-400">{neg.negotiationNumber}</span>
              <Badge variant={statusInfo.variant}>{statusInfo.key ? t(statusInfo.key) : statusKey}</Badge>
              <span className="text-xs text-slate-500 font-medium">{t('negotiationDetail.roundRound', { round })}</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#06245B]">{prodName}</h1>
            {neg.productSku && <p className="text-xs text-slate-400 font-mono mt-1">SKU: {neg.productSku}</p>}
          </div>

          <div className="bg-[#EAF4FF]/60 rounded-2xl p-4 border border-[#1266D6]/20 text-start sm:text-end shrink-0">
            <span className="text-xs text-slate-500 block">{t('negotiationDetail.currentPrice')}</span>
            <span className="text-xl font-extrabold text-[#06245B]">
              {fmt.currency(price, neg.currency)}
              {unit && <span className="text-xs font-normal text-slate-400"> / {unit}</span>}
            </span>
            <span className="text-xs font-semibold text-slate-600 block mt-0.5">
              {t('rfqDetail.qty')} {fmt.number(qty)} {unit}
            </span>
            <span className="text-xs font-bold text-[#1266D6] block mt-1">
              {t('negotiationDetail.total')} {fmt.currency(total, neg.currency)}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 pt-6 text-xs">
          <div>
            <span className="text-slate-400 block mb-1">{t('deal.buyer')}</span>
            <span className="font-bold text-[#06245B] text-sm flex items-center gap-1.5">
              <Building2 size={14} className="text-[#1266D6]" />
              {neg.buyerCompanyName}
            </span>
          </div>
          <div>
            <span className="text-slate-400 block mb-1">{t('deal.supplier')}</span>
            <span className="font-bold text-[#06245B] text-sm flex items-center gap-1.5">
              <Building2 size={14} className="text-emerald-600" />
              {neg.supplierCompanyName}
            </span>
          </div>
          <div>
            <span className="text-slate-400 block mb-1">{t('negotiationDetail.leadTime')}</span>
            <span className="font-semibold text-slate-800 flex items-center gap-1.5">
              <Calendar size={14} className="text-slate-400" />
              {neg.deliveryLeadTimeDays ? t('negotiationDetail.deliveryleadtimedaysDays', { deliveryLeadTimeDays: neg.deliveryLeadTimeDays }) : t('negotiationDetail.notSpecified')}
            </span>
          </div>
          <div>
            <span className="text-slate-400 block mb-1">{t('rfq.deliveryAddress')}</span>
            <span className="font-semibold text-slate-800 flex items-center gap-1.5">
              <MapPin size={14} className="text-slate-400" />
              {neg.deliveryAddress || t('negotiationDetail.toBeAgreed')}
            </span>
          </div>
        </div>

        {neg.rejectionReason && (
          <p className="mt-4 text-xs text-red-700 bg-red-50 border border-red-100 rounded-xl p-3">
            <strong>{t('negotiationDetail.rejectionReason')}</strong>
            {neg.rejectionReason}
          </p>
        )}

        {/* Actions only while the negotiation is open and the feature is ON */}
        {!isTerminal && actionsEnabled && (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 bg-slate-50 p-4 rounded-2xl">
            <div className="text-xs font-medium text-slate-600">{waitingText}</div>
            <div className="flex flex-wrap items-center gap-2">
              {isMyTurn && (
                <>
                  <Button variant="outline" size="sm" onClick={openCounter} disabled={busy}>
                    {t('negotiationDetail.counteroffer')}
                  </Button>
                  <Button variant="primary" size="sm" onClick={() => open('accept')} disabled={busy}>
                    {t('offer.accept')}
                  </Button>
                  <Button variant="danger" size="sm" onClick={() => open('reject')} disabled={busy}>
                    {t('admin.reject')}
                  </Button>
                </>
              )}
              {canCancel && (
                <Button variant="ghost" size="sm" onClick={() => open('cancel')} disabled={busy}>
                  {t('negotiationDetail.cancelNegotiation')}
                </Button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* History */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/80 shadow-xs space-y-4">
        <h3 className="font-extrabold text-[#06245B] text-lg flex items-center gap-2">
          <Clock size={18} className="text-[#1266D6]" />
          <span>{t('negotiationDetail.negotiationHistory')}</span>
        </h3>

        <div className="space-y-4 pt-2">
          {neg.revisions?.map((rev) => {
            const byBuyer = rev.proposedByCompanyId === neg.buyerCompanyId
            const revTotal = rev.totalPrice ?? (rev.unitPrice || 0) * (rev.quantity || 0)
            return (
              <div
                key={rev.revisionNumber}
                className={`p-4 rounded-2xl border space-y-2.5 ${byBuyer ? 'bg-[#F4F7FB]/70 border-blue-100' : 'bg-emerald-50/50 border-emerald-100'}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-[#06245B] px-2 py-0.5 rounded bg-white border border-slate-200">
                      {t('negotiationDetail.roundRevisionnumber', { revisionNumber: rev.revisionNumber })}
                    </span>
                    <span className="font-semibold text-slate-700">{byBuyer ? t('deal.buyer') : t('deal.supplier')}</span>
                    <Avatar userId={rev.proposedByUserId} src={rev.proposedByAvatarUrl} size="xs" />
                  </div>
                  <span className="text-slate-400 font-mono">{formatDateTime(rev.createdAtUtc)}</span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs pt-1">
                  <div>
                    <span className="text-slate-400 block">{t('quote.compare.unitPrice')}</span>
                    <strong className="text-slate-800 text-sm">{fmt.currency(rev.unitPrice, neg.currency)}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block">{t('rfq.quantity')}</span>
                    <strong className="text-slate-800 text-sm">{fmt.number(rev.quantity)} {unit}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block">{t('po.card.total')}</span>
                    <strong className="text-[#1266D6] text-sm">{fmt.currency(revTotal, neg.currency)}</strong>
                  </div>
                </div>

                {rev.notes && (
                  <p className="text-xs text-slate-600 bg-white/70 p-2.5 rounded-xl border border-slate-100">
                    <strong>{t('negotiationDetail.notes')}</strong>
                    {rev.notes}
                  </p>
                )}
              </div>
            )
          })}
        </div>
      </div>

      {/* Modals */}
      <ActionModal
        isOpen={actionType === 'counter'}
        title={t('negotiationDetail.submitCounteroffer')}
        onClose={close}
        error={actionError}
        isAr={isAr}
        pending={counterMutation.isPending}
        confirmDisabled={!(Number(counterPrice) > 0) || !(Number(counterQty) > 0) || Boolean(negotiationNoteError(counterNotes))}
        confirmLabel={t('negotiationDetail.sendCounteroffer')}
        onConfirm={() => counterMutation.mutate()}
      >
        <div>
          <label className="block font-bold text-[#06245B] mb-1">
            {t('negotiationDetail.newUnitPrice')} ({neg.currency})
          </label>
          <NumberField value={counterPrice} onChange={setCounterPrice} min={0.01} step={1} decimals={2} suffix={neg.currency} />
        </div>
        <div>
          <label className="block font-bold text-[#06245B] mb-1">{t('rfq.quantity')} {unit && `(${unit})`}</label>
          <NumberField value={counterQty} onChange={setCounterQty} min={1} step={1} decimals={2} suffix={unit} />
        </div>
        <div>
          <label className="block font-bold text-[#06245B] mb-1">{t('order.modal.notes')}</label>
          <textarea rows={2} value={counterNotes} maxLength={NEGOTIATION_NOTE_MAX} onChange={(e) => setCounterNotes(e.target.value)} className="w-full p-2.5 rounded-xl border border-slate-300" />
          <NoteHint text={counterNotes} lang={language} />
        </div>
      </ActionModal>

      <ActionModal
        isOpen={actionType === 'accept'}
        title={t('negotiationDetail.confirmAcceptance')}
        onClose={close}
        error={actionError}
        isAr={isAr}
        pending={acceptMutation.isPending}
        confirmLabel={t('negotiationDetail.confirmAccept')}
        onConfirm={() => acceptMutation.mutate()}
      >
        <p className="text-slate-600 leading-relaxed">
          {t('negotiationDetail.youAreAcceptingCurrency', { currency: fmt.currency(price, neg.currency), qty: fmt.number(qty) })}
        </p>
      </ActionModal>

      <ActionModal
        isOpen={actionType === 'reject'}
        title={t('offer.reject')}
        onClose={close}
        error={actionError}
        isAr={isAr}
        confirmVariant="danger"
        pending={rejectMutation.isPending}
        confirmLabel={t('negotiationDetail.confirmReject')}
        confirmDisabled={Boolean(negotiationNoteError(rejectReason))}
        onConfirm={() => rejectMutation.mutate()}
      >
        <div>
          <label className="block font-bold text-[#06245B] mb-1">{t('negotiationDetail.reasonOptional')}</label>
          <textarea rows={2} value={rejectReason} maxLength={NEGOTIATION_NOTE_MAX} onChange={(e) => setRejectReason(e.target.value)} className="w-full p-2.5 rounded-xl border border-slate-300" />
          <NoteHint text={rejectReason} lang={language} />
        </div>
      </ActionModal>

      <ActionModal
        isOpen={actionType === 'cancel'}
        title={t('negotiationDetail.cancelNegotiation')}
        onClose={close}
        error={actionError}
        isAr={isAr}
        confirmVariant="danger"
        pending={cancelMutation.isPending}
        confirmLabel={t('negotiationDetail.confirmCancel')}
        onConfirm={() => cancelMutation.mutate()}
      >
        <p className="text-slate-600">
          {t('negotiationDetail.aCancelledNegotiationCannot')}
        </p>
      </ActionModal>
    </div>
  )
}
import Avatar from '../../components/ui/Avatar'
