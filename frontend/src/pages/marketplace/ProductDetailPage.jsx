import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, ArrowRight, AlertCircle, Package } from 'lucide-react'
import { catalogService } from '../../shared/api/services/catalogService'
import { useTranslation } from '../../hooks/useTranslation'
import { useFormat } from '../../hooks/useFormat'
import { useUnitLabel } from '../../hooks/useLabels'
import { useProductActions } from '../../hooks/useProductActions'
import { parseProductImages } from '../../shared/api/services/photoService'
import {
  PricingBadge, PriceBlock, MoqLeadTime, ProductActions, SupplierLine, productName, categoryLabel,
} from '../../components/catalog/ProductCard'
import { specRowsOf } from '../../components/catalog/productSpecs'
import PhotoLightbox from '../../components/photos/PhotoLightbox'
import Button from '../../components/ui/Button'
import { ROUTES } from '../../constants/routes'

const HOW_STEPS = ['step1', 'step2', 'step3', 'step4', 'step5', 'step6', 'step7']

function Gallery({ images, name }) {
  const { t } = useTranslation()
  const [index, setIndex] = useState(0)
  const [open, setOpen] = useState(false)
  if (!images.length) {
    return (
      <div className="aspect-[4/3] rounded-3xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-300" data-testid="image-placeholder">
        <Package size={56} />
      </div>
    )
  }
  const photos = images.map((src) => ({ id: src, src }))
  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t('photo.open', { n: index + 1 })}
        className="relative block w-full aspect-[4/3] rounded-3xl overflow-hidden bg-slate-100 border border-slate-200"
      >
        <img src={images[index]} alt={name} className="absolute inset-0 w-full h-full object-cover" />
      </button>
      {images.length > 1 && (
        <ul className="flex gap-2 overflow-x-auto" data-testid="gallery-thumbs">
          {images.map((src, i) => (
            <li key={src}>
              <button
                type="button"
                onClick={() => setIndex(i)}
                aria-label={t('photo.open', { n: i + 1 })}
                aria-current={i === index ? 'true' : undefined}
                className={`relative block w-20 h-16 rounded-xl overflow-hidden border-2 ${i === index ? 'border-[#1266D6]' : 'border-transparent'}`}
              >
                <img src={src} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {open && <PhotoLightbox photos={photos} startIndex={index} onClose={() => setOpen(false)} />}
    </div>
  )
}

export default function ProductDetailPage() {
  const { id } = useParams()
  const { t, language } = useTranslation()
  const isAr = language === 'ar'
  const fmt = useFormat()
  const unitLabel = useUnitLabel()
  const { actionState, ownCompanyId, onBuy, onNegotiate, modals } = useProductActions()
  const BackIcon = isAr ? ArrowRight : ArrowLeft

  const { data: product, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['catalog', 'product', id],
    queryFn: () => catalogService.getProduct(id),
    staleTime: 30_000,
    retry: (count, err) => !err?.response && count < 2, // retry only network failures, not 404 / 5xx answers
  })
  const { data: categories } = useQuery({
    queryKey: ['catalog', 'categories'],
    queryFn: () => catalogService.getCategories(),
    staleTime: 60_000,
  })
  const { data: templates } = useQuery({
    queryKey: ['catalog', 'sector-templates', 'public'],
    queryFn: () => catalogService.getSectorTemplates(),
    staleTime: 5 * 60_000,
  })

  const back = (
    <Link to={ROUTES.MARKETPLACE} className="inline-flex items-center gap-1.5 text-sm font-bold text-[#1266D6] hover:underline">
      <BackIcon size={16} />
      {t('marketplace.detail.back')}
    </Link>
  )

  if (isLoading) {
    return (
      <div className="space-y-4 animate-pulse" aria-busy="true" data-testid="detail-skeleton">
        <div className="h-5 w-40 bg-slate-200 rounded" />
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="aspect-[4/3] bg-slate-200 rounded-3xl" />
          <div className="space-y-3">
            <div className="h-8 w-3/4 bg-slate-200 rounded" />
            <div className="h-24 bg-slate-100 rounded-2xl" />
            <div className="h-10 bg-slate-200 rounded" />
          </div>
        </div>
      </div>
    )
  }

  if (isError || !product) {
    const notFound = error?.response?.status === 404
    return (
      <div className="space-y-4">
        {back}
        <div className="bg-white rounded-3xl p-12 border border-slate-200/80 text-center space-y-4">
          <AlertCircle size={36} className={`mx-auto ${notFound ? 'text-slate-400' : 'text-red-500'}`} />
          <h1 className="font-bold text-[#06245B]">{notFound ? t('marketplace.detail.notAvailable') : t('marketplace.detail.loadError')}</h1>
          <p className="text-sm text-slate-500">{notFound ? t('marketplace.detail.notAvailableHint') : ''}</p>
          {notFound ? (
            <Button as={Link} to="/marketplace" variant="outline" size="sm">{t('marketplace.detail.back')}</Button>
          ) : (
            <Button variant="outline" size="sm" onClick={() => refetch()}>{t('myOffers.retry')}</Button>
          )}
        </div>
      </div>
    )
  }

  const name = productName(product, isAr)
  const category = categoryLabel(product, isAr)
  const images = parseProductImages(product.imageUrlsJson)
  const specRows = specRowsOf(product, templates, categories, isAr)
  const description = isAr ? product.descriptionAr || product.descriptionEn : product.descriptionEn || product.descriptionAr
  const unit = unitLabel(product.unit)
  const hasStock = product.availableQuantity !== null && product.availableQuantity !== undefined

  return (
    <div className="space-y-6">
      {back}
      <div className="grid lg:grid-cols-2 gap-6 lg:gap-8 items-start">
        <Gallery images={images} name={name} />

        <div className="space-y-5">
          <div className="flex items-center justify-between gap-2">
            {category ? (
              <span className="text-xs font-bold text-[#1266D6] bg-blue-50 px-2.5 py-0.5 rounded-full border border-blue-100">{category}</span>
            ) : <span />}
            <PricingBadge product={product} />
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#06245B] leading-snug">{name}</h1>

          <PriceBlock product={product} isAr={isAr} />

          <dl className="grid grid-cols-2 gap-3 text-sm" data-testid="product-facts">
            <div className="rounded-2xl bg-slate-50 border border-slate-100 p-3 col-span-2 sm:col-span-1">
              <MoqLeadTime product={product} />
            </div>
            {hasStock && (
              <div className="rounded-2xl bg-slate-50 border border-slate-100 p-3">
                <dt className="text-xs text-slate-400">{t('supplierProducts.availableStock')}</dt>
                <dd className="font-semibold text-[#06245B]">{fmt.number(product.availableQuantity)} {unit}</dd>
              </div>
            )}
          </dl>

          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 space-y-2">
            <h2 className="text-xs font-bold text-slate-400">{t('marketplace.detail.supplier')}</h2>
            <SupplierLine product={product} isAr={isAr} />
          </div>

          <div className="flex items-center gap-2 flex-wrap" data-testid="detail-actions">
            <ProductActions
              product={product}
              actionState={actionState}
              ownCompanyId={ownCompanyId}
              onNegotiate={onNegotiate}
              onBuy={onBuy}
              size="md"
            />
          </div>

          <details className="rounded-2xl bg-slate-50 border border-slate-100 p-4 text-xs text-slate-500">
            <summary className="cursor-pointer font-bold text-[#06245B]">{t('marketplace.how.title')}</summary>
            <ol className="list-decimal ps-4 mt-2 space-y-1 leading-relaxed">
              {HOW_STEPS.map((k) => <li key={k}>{t(`marketplace.how.${k}`)}</li>)}
            </ol>
            <p className="mt-2 text-[11px] text-slate-400">{t('marketplace.how.note')}</p>
          </details>
        </div>
      </div>

      {(specRows.length > 0 || product.specifications) && (
        <section className="bg-white rounded-3xl border border-slate-200/80 p-5 sm:p-6">
          <h2 className="font-bold text-[#06245B] mb-3">{t('marketplace.detail.specs')}</h2>
          {specRows.length > 0 && (
            <dl className="grid sm:grid-cols-2 gap-x-8 gap-y-2 text-sm" data-testid="spec-table">
              {specRows.map((r) => (
                <div key={r.key} className="flex justify-between gap-4 border-b border-slate-100 py-1.5">
                  <dt className="text-slate-500">{r.label}</dt>
                  <dd className="font-semibold text-[#06245B] text-end">{r.value}</dd>
                </div>
              ))}
            </dl>
          )}
          {product.specifications && (
            <p className="mt-3 text-sm text-slate-600 whitespace-pre-line">{product.specifications}</p>
          )}
        </section>
      )}

      {description && (
        <section className="bg-white rounded-3xl border border-slate-200/80 p-5 sm:p-6">
          <h2 className="font-bold text-[#06245B] mb-3">{t('marketplace.detail.description')}</h2>
          <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-line">{description}</p>
        </section>
      )}

      {modals}
    </div>
  )
}
