import { useParams, useNavigate } from 'react-router-dom'
import { useQuery, useMutation } from '@tanstack/react-query'
import { useForm, useFieldArray } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { rfqService } from '../../shared/api/services/rfqService'
import { offerService } from '../../shared/api/services/offerService'
import { catalogService } from '../../shared/api/services/catalogService'
import { useTranslation } from '../../hooks/useTranslation'
import { useToast } from '../../hooks/useToast'
import { usePermissions } from '../../hooks/usePermissions'
import { matchGovernorate, useGovernorates } from '../../hooks/useGovernorates'
import { formatCurrency } from '../../utils/format'
import { Card, CardHeader } from '../../components/ui/Card'
import Input from '../../components/ui/Input'
import Button from '../../components/ui/Button'
import { PageSpinner } from '../../components/ui/Spinner'
import QuoteTermsFields from '../../components/offers/QuoteTermsFields'
import OfferPhotoField from '../../components/offers/OfferPhotoField'
import { usePhotoDrafts, uploadDrafts } from '../../components/photos/usePhotoDrafts'
import { photoService } from '../../shared/api/services/photoService'
import { buildQuoteSchema, quoteTermsPayload } from '../../shared/validation/quoteSchema'

const offerSchema = buildQuoteSchema()

export default function SubmitOfferPage() {
  const { rfqId } = useParams()
  const navigate = useNavigate()
  const { t } = useTranslation()
  const { canSubmitOffers } = usePermissions()

  const { data: rfq, isLoading: rfqLoading } = useQuery({
    queryKey: ['rfq', rfqId],
    queryFn: () => rfqService.get(rfqId),
    enabled: !!rfqId,
  })

  const { data: units, isLoading: unitsLoading } = useQuery({
    queryKey: ['catalog', 'units'],
    queryFn: catalogService.getUnits,
  })

  if (!canSubmitOffers) {
    return <div className="text-center py-16 text-[#EF4444]">{t('quote.noPermission')}</div>
  }

  if (rfqLoading || unitsLoading) return <PageSpinner />

  if (!rfq) {
    return <div className="text-center py-16 text-[#64748B]">{t('quote.rfqNotFound')}</div>
  }

  if (rfq.status !== 'Published') {
    return (
      <div className="text-center py-16">
        <p className="text-[#64748B]">{t('quote.rfqClosed')}</p>
        <Button variant="ghost" className="mt-4" onClick={() => navigate(`/rfqs/${rfqId}`)}>
          {t('quote.backToRfq')}
        </Button>
      </div>
    )
  }

  return <OfferForm key={rfqId} rfqId={rfqId} rfq={rfq} units={units} />
}

function OfferForm({ rfqId, rfq, units }) {
  const navigate = useNavigate()
  const { t, language } = useTranslation()
  const isAr = language === 'ar'
  const toast = useToast()
  const { governorates } = useGovernorates(isAr)
  const buyerGovernorate = matchGovernorate(governorates, rfq.deliveryGovernorate)
  const BackIcon = isAr ? ArrowRight : ArrowLeft

  const {
    register,
    control,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(offerSchema),
    defaultValues: {
      deliveryLeadTimeDays: 7,
      paymentTerms: '',
      validityDateUtc: '',
      notes: '',
      depositPercent: '',
      deliveryScope: '',
      deliveryGovernorateCodes: [],
      deliveryCost: '',
      items:
        rfq.items?.map((item) => ({
          rfqItemId: item.id,
          unitPrice: item.targetPricePerUnit || '',
          offeredQuantity: item.quantity,
          notes: '',
        })) || [],
    },
  })

  const { fields } = useFieldArray({ control, name: 'items' })

  const photos = usePhotoDrafts()
  const submitMutation = useMutation({
    mutationFn: async (data) => {
      const offer = await offerService.create(rfqId, data)
      // Photos are optional: a photo that fails never undoes the quote that was just submitted.
      const failedPhotos = await uploadDrafts(photos, (file, onProgress) => photoService.uploadOffer(offer.id, file, onProgress))
      return { offer, failedPhotos }
    },
    onSuccess: ({ failedPhotos }) => {
      toast.success(t('quote.submitted'))
      if (failedPhotos) toast.warning(t('photo.someFailedQuote', { count: failedPhotos }))
      navigate(`/rfqs/${rfqId}`)
    },
    onError: (err) => toast.error(err?.message || t('quote.submitFailed')),
  })

  const watchedItems = watch('items')
  const scope = watch('deliveryScope')
  const selectedCodes = watch('deliveryGovernorateCodes') || []
  const deliveryCost = Number(watch('deliveryCost') || 0)

  const unitMap = {}
  units?.forEach((u) => {
    unitMap[u.id] = u
  })
  const itemName = (item) => (isAr ? item?.materialNameAr || item?.materialNameEn : item?.materialNameEn || item?.materialNameAr) || item?.materialCode

  const onSubmit = (data) => {
    submitMutation.mutate({
      deliveryLeadTimeDays: Number(data.deliveryLeadTimeDays),
      paymentTerms: data.paymentTerms?.trim() || '',
      validityDateUtc: new Date(data.validityDateUtc).toISOString(),
      notes: data.notes?.trim() || undefined,
      ...quoteTermsPayload(data),
      items: data.items.map((it, idx) => ({
        rfqItemId: it.rfqItemId || rfq?.items?.[idx]?.id,
        unitPrice: Number(it.unitPrice),
        offeredQuantity: Number(it.offeredQuantity || rfq?.items?.[idx]?.quantity || 1),
        notes: it.notes?.trim() || undefined,
      })),
    })
  }

  const itemsTotal =
    watchedItems?.reduce((sum, it, idx) => {
      const qty = Number(it?.offeredQuantity || rfq?.items?.[idx]?.quantity || 0)
      return sum + qty * Number(it?.unitPrice || 0)
    }, 0) || 0
  const grandTotal = itemsTotal + (scope && scope !== 'WarehousePickup' ? deliveryCost : 0)
  const notDeliveringToBuyer =
    (scope === 'WarehousePickup') || (scope === 'SelectedGovernorates' && buyerGovernorate && !selectedCodes.includes(buyerGovernorate.code))

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <button
        onClick={() => navigate(`/rfqs/${rfqId}`)}
        className="flex items-center gap-2 text-sm text-[#64748B] hover:text-[#06245B] transition-colors"
      >
        <BackIcon size={16} />
        {t('quote.backToRfq')}
      </button>

      <div>
        <h1 className="text-2xl font-bold text-[#06245B]">{t('quote.title')}</h1>
        <p className="text-sm text-[#64748B] mt-1">
          <span dir="ltr">{rfq.rfqNumber}</span> · {t('quote.buyerGovernorate')}: {buyerGovernorate ? (isAr ? buyerGovernorate.nameAr : buyerGovernorate.nameEn) : rfq.deliveryGovernorate}
        </p>
      </div>

      <Card>
        <CardHeader title={t('quote.items.title')} subtitle={t('quote.items.subtitle')} />
        <div className="space-y-2">
          {rfq.items?.map((item) => (
            <div key={item.id} className="flex items-center justify-between py-2 border-b border-[rgba(6,36,91,0.06)] last:border-0">
              <div>
                <p className="text-sm font-medium text-[#06245B]">{itemName(item)}</p>
                <p className="text-xs text-[#64748B]">
                  {t('quote.items.qty')}: <span dir="ltr">{item.quantity} {unitMap[item.unitOfMeasureId]?.symbol ?? ''}</span>
                </p>
              </div>
              {item.targetUnitPrice && (
                <span className="text-xs text-[#64748B]">
                  {t('quote.items.target')}: {formatCurrency(item.targetUnitPrice, language)}
                </span>
              )}
            </div>
          ))}
        </div>
      </Card>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-6" noValidate>
        <Card>
          <CardHeader title={t('quote.pricing.title')} />
          <div className="space-y-4">
            {fields.map((field, idx) => {
              const rfqItem = rfq.items?.[idx]
              const unit = unitMap[rfqItem?.unitOfMeasureId]
              const priceError = errors.items?.[idx]?.unitPrice?.message
              const noteError = errors.items?.[idx]?.notes?.message
              return (
                <div key={field.id} className="p-4 bg-[#F4F7FB] rounded-xl">
                  <input type="hidden" {...register(`items.${idx}.rfqItemId`)} value={rfqItem?.id} />
                  <input type="hidden" {...register(`items.${idx}.offeredQuantity`)} value={rfqItem?.quantity || 1} />
                  <p className="text-sm font-semibold text-[#06245B] mb-3">
                    {itemName(rfqItem)}
                    <span className="text-[#64748B] font-normal ms-2" dir="ltr">
                      ({rfqItem?.quantity} {unit?.symbol})
                    </span>
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Input
                      {...register(`items.${idx}.unitPrice`)}
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      min="0.01"
                      dir="ltr"
                      label={t('quote.pricing.unitPrice', { unit: unit?.symbol ?? t('quote.pricing.unit') })}
                      placeholder="0.00"
                      error={priceError ? t(priceError) : undefined}
                      required
                    />
                    <Input
                      {...register(`items.${idx}.notes`)}
                      label={t('quote.pricing.itemNotes')}
                      maxLength={300}
                      error={noteError ? t(noteError) : undefined}
                    />
                  </div>
                  {Number(watchedItems?.[idx]?.unitPrice) > 0 && rfqItem?.quantity > 0 && (
                    <p className="text-xs text-[#1266D6] mt-2">
                      {t('quote.pricing.lineTotal')}: {formatCurrency(Number(watchedItems[idx].unitPrice) * rfqItem.quantity, language)}
                    </p>
                  )}
                </div>
              )
            })}
          </div>
        </Card>

        <Card>
          <CardHeader title={t('quote.terms.title')} />
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                {...register('deliveryLeadTimeDays')}
                type="number"
                dir="ltr"
                label={t('quote.leadTime.label')}
                error={errors.deliveryLeadTimeDays?.message ? t(errors.deliveryLeadTimeDays.message) : undefined}
                required
              />
              <Input
                {...register('validityDateUtc')}
                type="date"
                label={t('quote.validity.label')}
                error={errors.validityDateUtc?.message ? t(errors.validityDateUtc.message) : undefined}
                required
                min={new Date().toISOString().split('T')[0]}
              />
            </div>

            <QuoteTermsFields register={register} control={control} setValue={setValue} errors={errors} />

            <Input
              {...register('paymentTerms')}
              label={t('quote.paymentTerms.label')}
              placeholder={t('quote.paymentTerms.placeholder')}
              maxLength={250}
              error={errors.paymentTerms?.message ? t(errors.paymentTerms.message) : undefined}
            />

            <OfferPhotoField drafts={photos}  disabled={submitMutation.isPending} />
          </div>
        </Card>

        {notDeliveringToBuyer && (
          <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            {t(scope === 'WarehousePickup' ? 'quote.warn.pickup' : 'quote.warn.notBuyerGovernorate')}
          </div>
        )}

        <div className="bg-[#EAF4FF] border border-[#1266D6]/20 rounded-xl p-4 space-y-1">
          <div className="flex items-center justify-between text-sm text-[#475569]">
            <span>{t('quote.total.items')}</span>
            <span>{formatCurrency(itemsTotal, language)}</span>
          </div>
          {scope && scope !== 'WarehousePickup' && (
            <div className="flex items-center justify-between text-sm text-[#475569]">
              <span>{t('quote.total.delivery')}</span>
              <span>{formatCurrency(deliveryCost, language)}</span>
            </div>
          )}
          <div className="flex items-center justify-between pt-1">
            <p className="text-xs text-[#64748B] font-semibold">{t('quote.total.grand')}</p>
            <p className="text-2xl font-bold text-[#06245B]">{formatCurrency(grandTotal, language)}</p>
          </div>
        </div>

        <div className="flex gap-3 justify-end">
          <Button type="button" variant="ghost" onClick={() => navigate(`/rfqs/${rfqId}`)}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" variant="primary" loading={submitMutation.isPending}>
            {t('quote.submit')}
          </Button>
        </div>
      </form>
    </div>
  )
}
