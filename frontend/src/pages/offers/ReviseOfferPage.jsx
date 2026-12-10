import { useParams, useNavigate } from 'react-router-dom'
import { useQuery, useMutation } from '@tanstack/react-query'
import { useForm, useFieldArray } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { offerService } from '../../shared/api/services/offerService'
import { useTranslation } from '../../hooks/useTranslation'
import { useToast } from '../../hooks/useToast'
import { formatDate, formatCurrency } from '../../utils/format'
import { Card, CardHeader } from '../../components/ui/Card'
import Input from '../../components/ui/Input'
import Textarea from '../../components/ui/Textarea'
import Button from '../../components/ui/Button'
import { PageSpinner } from '../../components/ui/Spinner'
import QuoteTermsFields from '../../components/offers/QuoteTermsFields'
import OfferPhotoField from '../../components/offers/OfferPhotoField'
import { usePhotoDrafts, uploadDrafts } from '../../components/photos/usePhotoDrafts'
import { photoService } from '../../shared/api/services/photoService'
import QuoteTermsSummary from '../../components/offers/QuoteTermsSummary'
import { buildQuoteSchema, quoteTermsPayload } from '../../shared/validation/quoteSchema'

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

  if (isLoading) return <PageSpinner />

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

  return <ReviseForm key={offer.id} offerId={offerId} offer={offer} />
}

/** Prefill the delivery terms from the current quote (older quotes have no scope yet). */
function termsDefaults(offer) {
  const terms = offer.terms
  return {
    depositPercent: terms?.depositPercent ?? '',
    deliveryScope: terms?.deliveryScope ?? '',
    deliveryGovernorateCodes: terms?.deliveryGovernorates?.map((g) => g.code) ?? [],
    deliveryCost: terms?.deliveryScope && terms.deliveryScope !== 'WarehousePickup' ? terms?.deliveryCost ?? '' : '',
  }
}

function ReviseForm({ offerId, offer }) {
  const navigate = useNavigate()
  const { t, language } = useTranslation()
  const isAr = language === 'ar'
  const toast = useToast()
  const BackIcon = isAr ? ArrowRight : ArrowLeft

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
      validityDateUtc: offer.validityDateUtc?.split('T')[0] ?? '',
      changeSummary: '',
      notes: offer.notes ?? '',
      ...termsDefaults(offer),
      items:
        offer.items?.map((it) => ({
          rfqItemId: it.rfqItemId,
          unitPrice: it.unitPrice,
          offeredQuantity: it.offeredQuantity,
          notes: it.notes ?? '',
        })) ?? [],
    },
  })

  const { fields } = useFieldArray({ control, name: 'items' })
  const watchedItems = watch('items')
  const scope = watch('deliveryScope')
  const deliveryCost = Number(watch('deliveryCost') || 0)

  const photos = usePhotoDrafts()
  const reviseMutation = useMutation({
    mutationFn: async (data) => {
      const newOffer = await offerService.revise(offerId, {
        deliveryLeadTimeDays: Number(data.deliveryLeadTimeDays),
        paymentTerms: data.paymentTerms?.trim() || '',
        validityDateUtc: new Date(data.validityDateUtc).toISOString(),
        changeSummary: data.changeSummary.trim(),
        notes: data.notes?.trim() || undefined,
        ...quoteTermsPayload(data),
        items: data.items.map((it) => ({
          rfqItemId: it.rfqItemId,
          unitPrice: Number(it.unitPrice),
          offeredQuantity: Number(it.offeredQuantity),
          notes: it.notes?.trim() || undefined,
        })),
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
    watchedItems?.reduce((sum, it, idx) => {
      const qty = Number(it?.offeredQuantity || offer?.items?.[idx]?.offeredQuantity || 0)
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
              <p className="text-[#64748B]">{t('quote.paymentTerms.label')}</p>
              <p className="font-medium text-[#06245B]">{offer.paymentTerms}</p>
            </div>
          )}
        </div>
        <QuoteTermsSummary terms={offer.terms} className="mt-3" />
      </Card>

      <form onSubmit={handleSubmit((data) => reviseMutation.mutate(data))} className="space-y-6" noValidate>
        <Card>
          <CardHeader title={t('quote.revise.pricing')} subtitle={t('quote.revise.pricingHint')} />
          <div className="space-y-4">
            {fields.map((field, idx) => {
              const offerItem = offer.items?.[idx]
              const priceError = errors.items?.[idx]?.unitPrice?.message
              const noteError = errors.items?.[idx]?.notes?.message
              return (
                <div key={field.id} className="p-4 bg-[#F4F7FB] rounded-xl">
                  <input type="hidden" {...register(`items.${idx}.rfqItemId`)} value={offerItem?.rfqItemId} />
                  <input type="hidden" {...register(`items.${idx}.offeredQuantity`)} value={offerItem?.offeredQuantity || 1} />
                  <p className="text-sm font-semibold text-[#06245B] mb-3">
                    {offerItem?.rfqItemMaterialName || t('quote.items.itemN', { n: idx + 1 })}
                    <span className="text-[#64748B] font-normal ms-2" dir="ltr">({offerItem?.offeredQuantity})</span>
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Input
                      {...register(`items.${idx}.unitPrice`)}
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      min="0.01"
                      dir="ltr"
                      label={t('quote.pricing.unitPrice', { unit: t('quote.pricing.unit') })}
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
                  {Number(watchedItems?.[idx]?.unitPrice) > 0 && offerItem?.offeredQuantity > 0 && (
                    <p className="text-xs text-[#1266D6] mt-2">
                      {t('quote.pricing.lineTotal')}: {formatCurrency(Number(watchedItems[idx].unitPrice) * offerItem.offeredQuantity, language)}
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
