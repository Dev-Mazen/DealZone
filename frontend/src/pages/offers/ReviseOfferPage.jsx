import { useParams, useNavigate } from 'react-router-dom'
import { useQuery, useMutation } from '@tanstack/react-query'
import { useForm, useFieldArray } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { offerService } from '../../shared/api/services/offerService'
import { rfqService } from '../../shared/api/services/rfqService'
import { catalogService } from '../../shared/api/services/catalogService'
import { useTranslation } from '../../hooks/useTranslation'
import { useToast } from '../../hooks/useToast'
import { formatDate, formatCurrency } from '../../utils/format'
import { Card, CardHeader } from '../../components/ui/Card'
import Input from '../../components/ui/Input'
import Textarea from '../../components/ui/Textarea'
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
import QuoteTermsSummary from '../../components/offers/QuoteTermsSummary'
import { buildQuoteSchema, quoteTermsPayload, validityEndOf, validityDaysFrom } from '../../shared/validation/quoteSchema'
import { DEFAULT_PRESET, presetOf } from '../../utils/paymentPlan'
import { quoteItemDefaults, quoteItemPayload } from '../../shared/validation/quoteItems'
import DemoFillButton from '../../components/common/DemoAutofill'

const LEAD_TIME_CHOICES = [3, 7, 14, 30]
const VALIDITY_CHOICES = [7, 14, 30]

const reviseSchema = buildQuoteSchema({ revise: true })

export default function ReviseOfferPage() {
  const { offerId } = useParams()
  const navigate = useNavigate()
  const { t } = useTranslation()

  const { data: offer, isLoading } = useQuery({
    queryKey: ['offer', offerId],
    queryFn: () => offerService.get(offerId),
    enabled: !!offerId,
  })

  // The buyer's spec values and the unit labels, to show beside each line. A failed load never blocks the revision.
  const { data: rfq, isLoading: rfqLoading } = useQuery({
    queryKey: ['rfq', offer?.rfqId],
    queryFn: () => rfqService.get(offer.rfqId),
    enabled: !!offer?.rfqId,
    retry: false,
  })
  const { data: units } = useQuery({ queryKey: ['catalog', 'units'], queryFn: catalogService.getUnits, retry: false })

  if (isLoading || (offer?.rfqId && rfqLoading)) return <PageSpinner />

  if (!offer) {
    return <div className="text-center py-16 text-[#64748B]">{t('quote.revise.notFound')}</div>
  }

  if (!['Submitted', 'UnderReview'].includes(offer.status)) {
    return (
      <div className="text-center py-16">
        <p className="text-[#64748B]">{t('quote.revise.notAllowed')}</p>
        <Button variant="ghost" className="mt-4" onClick={() => navigate('/offers')}>
          {t('quote.revise.back')}
        </Button>
      </div>
    )
  }

  return <ReviseForm key={offer.id} offerId={offerId} offer={offer} rfq={rfq} units={units} />
}

/** Prefill the delivery terms from the current quote (older quotes have no scope yet). */
function termsDefaults(offer) {
  const terms = offer.terms
  // older quotes had no structured plan: open them on the default (30 / 70 on delivery); the old text stays as the note
  const hasPlan = terms?.depositPercent != null
  return {
    paymentPreset: hasPlan ? presetOf(terms.depositPercent, terms.balanceDueDays) : DEFAULT_PRESET,
    depositPercent: hasPlan ? terms.depositPercent : 30,
    balanceDueDays: hasPlan ? terms.balanceDueDays ?? 0 : 0,
    deliveryScope: terms?.deliveryScope ?? '',
    deliveryGovernorateCodes: terms?.deliveryGovernorates?.map((g) => g.code) ?? [],
    deliveryCost: terms?.deliveryScope && terms.deliveryScope !== 'WarehousePickup' ? terms?.deliveryCost ?? '' : '',
  }
}

function ReviseForm({ offerId, offer, rfq, units }) {
  const navigate = useNavigate()
  const { t, language } = useTranslation()
  const isAr = language === 'ar'
  const toast = useToast()
  const BackIcon = isAr ? ArrowRight : ArrowLeft
  // The RFQ line of a quote line (falls back to what the quote itself knows when the RFQ could not be loaded).
  const rfqItemOf = (it) =>
    rfq?.items?.find((r) => r.id === it.rfqItemId) ?? { id: it.rfqItemId, materialName: it.rfqItemMaterialName, quantity: it.requestedQuantity ?? it.offeredQuantity, specValues: {} }

  const {
    register,
    control,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(reviseSchema),
    defaultValues: {
      deliveryLeadTimeDays: offer.deliveryLeadTimeDays,
      paymentTerms: offer.paymentTerms ?? '',
      validityDays: validityDaysFrom(offer.validityDateUtc),
      changeSummary: '',
      notes: offer.notes ?? '',
      ...termsDefaults(offer),
      items: offer.items?.map((it) => quoteItemDefaults(rfqItemOf(it), it)) ?? [],
    },
  })

  const { fields } = useFieldArray({ control, name: 'items' })
  const watchedItems = watch('items')
  const templateFor = useItemTemplate()
  const setItem = (idx, patch) =>
    Object.entries(patch).forEach(([key, value]) => setValue(`items.${idx}.${key}`, value, { shouldDirty: true, shouldValidate: key === 'isAlternative' }))
  const unitMap = Object.fromEntries((units || []).map((u) => [u.id, u]))
  const scope = watch('deliveryScope')
  const deliveryCost = Number(watch('deliveryCost') || 0)

  const photos = usePhotoDrafts()
  const reviseMutation = useMutation({
    mutationFn: async (data) => {
      const newOffer = await offerService.revise(offerId, {
        deliveryLeadTimeDays: Number(data.deliveryLeadTimeDays),
        paymentTerms: data.paymentTerms?.trim() || '',
        validityDateUtc: validityEndOf(data.validityDays).toISOString(),
        changeSummary: data.changeSummary.trim(),
        notes: data.notes?.trim() || undefined,
        ...quoteTermsPayload(data),
        items: data.items.map((it) => quoteItemPayload(it)),
      })
      const failedPhotos = await uploadDrafts(photos, (file, onProgress) => photoService.uploadOffer(newOffer.id, file, onProgress))
      return { newOffer, failedPhotos }
    },
    onSuccess: ({ newOffer, failedPhotos }) => {
      toast.success(t('quote.revise.done'))
      if (failedPhotos) toast.warning(t('photo.someFailedQuote', { count: failedPhotos }))
      navigate(`/offers/${newOffer.id}/revisions`)
    },
    onError: (err) => toast.error(err?.message || t('quote.revise.failed')),
  })

  const itemsTotal =
    watchedItems?.reduce((sum, it) => {
      const qty = Number(it?.offeredQuantity || 0)
      return sum + qty * Number(it?.unitPrice || 0)
    }, 0) || 0
  const grandTotal = itemsTotal + (scope && scope !== 'WarehousePickup' ? deliveryCost : 0)

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <button
        onClick={() => navigate('/offers')}
        className="flex items-center gap-2 text-sm text-[#64748B] hover:text-[#06245B] transition-colors"
      >
        <BackIcon size={16} />
        {t('quote.revise.back')}
      </button>

      <div>
        <h1 className="text-2xl font-bold text-[#06245B]">{t('quote.revise.title')}</h1>
        <p className="text-sm text-[#64748B] mt-1">
          {t('quote.revise.submittedOn', { date: formatDate(offer.submittedAtUtc ?? offer.submittedAt, language) })}
        </p>
      </div>

      <Card>
        <CardHeader title={t('quote.revise.current')} />
        <div className="grid grid-cols-2 gap-3 text-sm">
          <div>
            <p className="text-[#64748B]">{t('quote.leadTime.label')}</p>
            <p className="font-medium text-[#06245B]">{t('quote.days', { count: offer.deliveryLeadTimeDays })}</p>
          </div>
          <div>
            <p className="text-[#64748B]">{t('quote.validity.label')}</p>
            <p className="font-medium text-[#06245B]">{formatDate(offer.validityDateUtc, language)}</p>
          </div>
          {offer.paymentTerms && (
            <div className="col-span-2">
              <p className="text-[#64748B]">{t('quote.paymentNote.shown')}</p>
              <p className="font-medium text-[#06245B]">{offer.paymentTerms}</p>
            </div>
          )}
        </div>
        <QuoteTermsSummary terms={offer.terms} className="mt-3" />
      </Card>

      <form onSubmit={handleSubmit((data) => reviseMutation.mutate(data))} className="space-y-6" noValidate>
        <DemoFillButton />
        <Card>
          <CardHeader title={t('quote.revise.pricing')} subtitle={t('quote.revise.pricingHint')} />
          {offer.rfqId && <RfqPhotos rfqId={offer.rfqId} />}
          <div className="space-y-4 mt-3">
            {fields.map((field, idx) => {
              const rfqItem = rfqItemOf(offer.items[idx])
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
                  disabled={reviseMutation.isPending}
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

            <OfferPhotoField drafts={photos} carriedFromOfferId={offerId} disabled={reviseMutation.isPending} />
          </div>
        </Card>

        <Card>
          <CardHeader title={t('quote.changeSummary.title')} subtitle={t('quote.changeSummary.hint')} />
          <Textarea
            {...register('changeSummary')}
            label={t('quote.changeSummary.label')}
            rows={3}
            maxLength={300}
            error={errors.changeSummary?.message ? t(errors.changeSummary.message) : undefined}
            required
          />
        </Card>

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
          <Button type="button" variant="ghost" onClick={() => navigate('/offers')}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" variant="primary" loading={reviseMutation.isPending}>
            {t('quote.revise.submit')}
          </Button>
        </div>
      </form>
    </div>
  )
}
