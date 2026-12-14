import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { X, Handshake, AlertCircle } from 'lucide-react'
import { negotiationService } from '../../shared/api/services/negotiationService'
import { useTranslation } from '../../hooks/useTranslation'
import { useUnitLabel } from '../../hooks/useLabels'
import { useFormat } from '../../hooks/useFormat'
import { NEGOTIATION_NOTE_MAX, negotiationNoteError } from '../../shared/validation/negotiationNote'
import { useToast } from '../../hooks/useToast'
import Button from '../ui/Button'
import Alert from '../ui/Alert'
import { NumberField } from '../ui/FormControls'
import DemoFillButton from '../common/DemoAutofill'

export default function NegotiationOfferModal({
  isOpen,
  onClose,
  product,
  onSuccess,
}) {
  const { language, t } = useTranslation()
  const isAr = language === 'ar'
  const navigate = useNavigate()
  const toast = useToast()
  const queryClient = useQueryClient()

  const [proposedQuantity, setProposedQuantity] = useState(product?.minimumOrderQuantity || 10)
  const [proposedUnitPrice, setProposedUnitPrice] = useState(product?.unitPrice || 1000)
  const [currency] = useState(product?.currency || 'EGP')
  const fmt = useFormat()
  const unitLabel = useUnitLabel()
  const [targetDeliveryDate, setTargetDeliveryDate] = useState(() => {
    const d = new Date()
    d.setDate(d.getDate() + (product?.deliveryLeadTimeDays || 14))
    return d.toISOString().split('T')[0]
  })
  const [deliveryLocation, setDeliveryLocation] = useState('')
  const [notes, setNotes] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState(null)

  if (!isOpen || !product) return null

  const prodName = isAr ? product.nameAr : (product.nameEn || product.nameAr)
  const unit = unitLabel(product.unit)
  const moq = product.minimumOrderQuantity || 1
  const numQty = Number(proposedQuantity) || 0
  const numPrice = Number(proposedUnitPrice) || 0
  const total = numQty * numPrice

  const handleSubmit = async (e) => {
    e.preventDefault()

    if (numQty < moq) {
      setErrorMsg(
        t('negotiationOffer.minimumOrderQuantityIs', { moq, unit })
      )
      return
    }

    if (numPrice <= 0) {
      setErrorMsg(
        t('negotiationOffer.pleaseSpecifyAValid')
      )
      return
    }

    const noteError = negotiationNoteError(notes)
    if (noteError) {
      setErrorMsg(t(noteError))
      return
    }

    setIsSubmitting(true)
    setErrorMsg(null)

    try {
      const payload = {
        catalogProductId: product.id,
        proposedUnitPrice: numPrice,
        quantity: numQty,
        deliveryLeadTimeDays: product?.deliveryLeadTimeDays || 7,
        deliveryAddress: deliveryLocation.trim() || undefined,
        notes: notes.trim() || undefined,
      }

      const res = await negotiationService.create(payload)
      queryClient.invalidateQueries({ queryKey: ['negotiations'] })

      toast.success(
        t('negotiationOffer.negotiationOfferSubmittedSuccessfully')
      )
      onClose()

      if (onSuccess) {
        onSuccess(res.id)
      } else {
        navigate(`/negotiations/${res.id}`)
      }
    } catch (err) {
      const detail =
        err?.problem?.detail ||
        err?.response?.data?.detail ||
        err?.response?.data?.message ||
        err?.message ||
        (t('negotiationOffer.failedToSubmitNegotiation'))
      setErrorMsg(detail)
    } finally {
      setIsSubmitting(false)
    }
  }

  const modalContent = (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-6 bg-[#06245B]/65 backdrop-blur-md overflow-hidden"
      dir={isAr ? 'rtl' : 'ltr'}
      role="dialog"
      aria-modal="true"
    >
      <div className="relative w-full max-w-xl max-h-[92vh] flex flex-col bg-white rounded-3xl shadow-2xl overflow-hidden animate-scale-in">
        {/* Header */}
        <div className="px-6 py-4.5 bg-gradient-to-r from-[#06245B] via-[#0A3078] to-[#1266D6] text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/10 backdrop-blur-sm border border-white/20 flex items-center justify-center">
              <Handshake size={20} className="text-[#00D9F5]" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white">
                {t('negotiationOffer.makeAPriceNegotiation')}
              </h2>
              <p className="text-xs text-slate-200">
                {t('negotiationOffer.submitStructuredPriceTerms')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0 overflow-hidden">
          <DemoFillButton className="px-5 sm:px-6 pt-4" />
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
            {/* Product summary card */}
            <div className="p-3.5 bg-[#EAF4FF]/60 rounded-2xl border border-[#1266D6]/20 flex items-center justify-between">
              <div>
                <span className="text-[11px] font-bold text-[#1266D6] bg-white px-2 py-0.5 rounded-full border border-blue-200">
                  {isAr ? product.categoryNameAr : (product.categoryNameEn || t('negotiationOffer.categoryFallback'))}
                </span>
                <h4 className="font-extrabold text-[#06245B] text-sm mt-1">{prodName}</h4>
                <p className="text-xs text-slate-500 font-medium">
                  {t('negotiationOffer.supplier')} {product.supplierCompanyName}
                </p>
              </div>
              <div className="text-end">
                {product.unitPrice != null ? (
                  <>
                    <span className="text-[11px] text-slate-400 block">{t('negotiationOffer.listedPrice')}</span>
                    <span className="text-sm font-bold text-[#06245B]">
                      {fmt.currency(product.unitPrice, currency)} / {unit}
                    </span>
                  </>
                ) : (
                  <span className="text-xs font-semibold text-amber-700 bg-amber-50 px-2 py-1 rounded-lg border border-amber-200">
                    {t('negotiationOffer.negotiable')}
                  </span>
                )}
              </div>
            </div>

            {errorMsg && (
              <Alert variant="danger" title={t('negotiationOffer.error')}>
                {errorMsg}
              </Alert>
            )}

            {/* Inputs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-[#06245B] mb-1.5">
                  {t('negotiationOffer.proposedQuantity')} <span className="text-red-500">*</span>
                </label>
                <NumberField
                  value={proposedQuantity}
                  onChange={(val) => setProposedQuantity(val)}
                  min={moq}
                  step={1}
                  decimals={2}
                  suffix={unit}
                  disabled={isSubmitting}
                />
                <p className="text-[10px] text-slate-400 mt-1">
                  {t('negotiationOffer.moqMoqUnit', { moq, unit })}
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#06245B] mb-1.5">
                  {t('negotiationOffer.proposedUnitPrice')} <span className="text-red-500">*</span>
                </label>
                <NumberField
                  value={proposedUnitPrice}
                  onChange={(val) => setProposedUnitPrice(val)}
                  min={0.01}
                  step={1}
                  decimals={2}
                  suffix={fmt.currencyLabel(currency)}
                  disabled={isSubmitting}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-[#06245B] mb-1.5">
                  {t('negotiationOffer.targetDeliveryDate')}
                </label>
                <input
                  type="date"
                  value={targetDeliveryDate}
                  min={new Date().toISOString().split('T')[0]}
                  onChange={(e) => setTargetDeliveryDate(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 focus:border-[#1266D6] text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#06245B] mb-1.5">
                  {t('negotiationOffer.deliveryLocation')}
                </label>
                <input
                  type="text"
                  placeholder={t('negotiationOffer.eG10thOf')}
                  value={deliveryLocation}
                  onChange={(e) => setDeliveryLocation(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 focus:border-[#1266D6] text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#06245B] mb-1.5">
                {t('negotiationOffer.notesOrConditions')}
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={NEGOTIATION_NOTE_MAX}
                placeholder={t('negotiationOffer.eGPaymentConditions')}
                className="w-full p-3 rounded-xl border border-slate-300 focus:border-[#1266D6] text-xs resize-none"
              />
              <p className={`mt-1 text-[11px] ${negotiationNoteError(notes) ? 'text-red-600' : 'text-slate-500'}`}>
                {negotiationNoteError(notes) ? t(negotiationNoteError(notes)) : t('negotiation.note.help')} ({notes.length}/{NEGOTIATION_NOTE_MAX})
              </p>
            </div>

            {/* Calculations total */}
            <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200 flex justify-between items-center text-sm font-bold text-[#06245B]">
              <span>{t('negotiationOffer.totalProposedOfferValue')}</span>
              <span className="text-base text-[#1266D6]">
                {fmt.currency(total, currency)}
              </span>
            </div>
          </div>

          {/* Footer */}
          <div className="p-4 sm:p-5 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-3 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="md"
              onClick={onClose}
              disabled={isSubmitting}
            >
              {t('common.cancel')}
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="md"
              loading={isSubmitting}
              icon={<Handshake size={16} />}
            >
              {isSubmitting
                ? (t('negotiationOffer.submitting'))
                : (t('negotiationOffer.submitOfferToSupplier'))}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )

  if (typeof document === 'undefined') return modalContent
  return createPortal(modalContent, document.body)
}

