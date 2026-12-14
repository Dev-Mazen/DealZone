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
import VerificationRequiredNotice from '../../components/verification/VerificationRequiredNotice'
import { matchGovernorate, useGovernorates } from '../../hooks/useGovernorates'
import { formatCurrency, formatDate } from '../../utils/format'
import { Card, CardHeader } from '../../components/ui/Card'
import Input from '../../components/ui/Input'
import Button from '../../components/ui/Button'
import { PageSpinner } from '../../components/ui/Spinner'
import QuoteTermsFields from '../../components/offers/QuoteTermsFields'
import OfferItemCard from '../../components/offers/OfferItemCard'
import DurationField from '../../components/offers/DurationField'
import { useItemTemplate } from '../../components/offers/useItemTemplate'
import { RfqPhotos } from '../../components/photos/ServerPhotos'
import OfferPhotoField from '../../components/offers/OfferPhotoField'
import { usePhotoDrafts, uploadDrafts } from '../../components/photos/usePhotoDrafts'
import { photoService } from '../../shared/api/services/photoService'
import { buildQuoteSchema, quoteTermsPayload, validityEndOf } from '../../shared/validation/quoteSchema'
import { DEFAULT_PRESET } from '../../utils/paymentPlan'
import { quoteItemDefaults, quoteItemPayload } from '../../shared/validation/quoteItems'
import DemoFillButton from '../../components/common/DemoAutofill'

const LEAD_TIME_CHOICES = [3, 7, 14, 30]
const VALIDITY_CHOICES = [7, 14, 30]

const offerSchema = buildQuoteSchema()

export default function SubmitOfferPage() {
  const { rfqId } = useParams()
  const navigate = useNavigate()
  const { t } = useTranslation()
  const { canSubmitOffers, couldSubmitOffers } = usePermissions()

  const { data: rfq, isLoading: rfqLoading } = useQuery({
    queryKey: ['rfq', rfqId],
    queryFn: () => rfqService.get(rfqId),
    enabled: !!rfqId,
  })

  const { data: units, isLoading: unitsLoading } = useQuery({
    queryKey: ['catalog', 'units'],
    queryFn: catalogService.getUnits,
  })

  if (couldSubmitOffers && !canSubmitOffers) return <VerificationRequiredNotice />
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
      validityDays: 7,
      notes: '',
      paymentPreset: DEFAULT_PRESET,
      depositPercent: 30,
      balanceDueDays: 0,
      deliveryScope: '',
      deliveryGovernorateCodes: [],
      deliveryCost: '',
      items: rfq.items?.map((item) => quoteItemDefaults(item)) || [],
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
  const templateFor = useItemTemplate()
  const setItem = (idx, patch) =>
    Object.entries(patch).forEach(([key, value]) => setValue(`items.${idx}.${key}`, value, { shouldDirty: true, shouldValidate: key === 'isAlternative' }))

  const onSubmit = (data) => {
    submitMutation.mutate({
      deliveryLeadTimeDays: Number(data.deliveryLeadTimeDays),
      paymentTerms: data.paymentTerms?.trim() || '',
      validityDateUtc: validityEndOf(data.validityDays).toISOString(),
      notes: data.notes?.trim() || undefined,
      ...quoteTermsPayload(data),
      items: data.items.map((it, idx) => quoteItemPayload({ ...it, rfqItemId: it.rfqItemId || rfq?.items?.[idx]?.id })),
    })
  }

  const itemsTotal =
    watchedItems?.reduce((sum, it) => {
      const qty = Number(it?.offeredQuantity || 0)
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

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-6" noValidate>
        <DemoFillButton />
        <Card>
          <CardHeader title={t('quote.pricing.title')} subtitle={t('quote.items.subtitle')} />
          <RfqPhotos rfqId={rfqId} />
          <div className="space-y-4 mt-3">
            {fields.map((field, idx) => {
              const rfqItem = rfq.items?.[idx]
              return (
                <OfferItemCard
                  key={field.id}
                  idx={idx}
                  rfqItem={rfqItem}
                  unit={unitMap[rfqItem?.unitOfMeasureId]}
                  template={templateFor(rfqItem)}
                  item={watchedItems?.[idx]}
                  register={register}
                  errors={errors}
                  onItem={setItem}
                  disabled={submitMutation.isPending}
                />
              )
            })}
          </div>
        </Card>

        <Card>
          <CardHeader title={t('quote.terms.title')} />
          <div className="space-y-4">
            <DurationField
              id="quote-lead-time"
              label={t('quote.leadTime.label')}
              choices={LEAD_TIME_CHOICES}
              value={watch('deliveryLeadTimeDays')}
              onChange={(v) => setValue('deliveryLeadTimeDays', v, { shouldDirty: true, shouldValidate: true })}
              error={errors.deliveryLeadTimeDays?.message ? t(errors.deliveryLeadTimeDays.message) : undefined}
            />
            <DurationField
              id="quote-validity"
              label={t('quote.validity.days')}
              choices={VALIDITY_CHOICES}
              value={watch('validityDays')}
              onChange={(v) => setValue('validityDays', v, { shouldDirty: true, shouldValidate: true })}
              error={errors.validityDays?.message ? t(errors.validityDays.message) : undefined}
              hint={t('quote.validity.until', { date: formatDate(validityEndOf(watch('validityDays') || 0), language) })}
            />

            <QuoteTermsFields register={register} control={control} setValue={setValue} errors={errors} />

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
