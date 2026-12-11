import { memo } from 'react'
import { Link } from 'react-router-dom'
import { Handshake, Building2, ShieldCheck, Star, Package } from 'lucide-react'
import { useTranslation } from '../../hooks/useTranslation'
import { useFormat } from '../../hooks/useFormat'
import { useUnitLabel } from '../../hooks/useLabels'
import { useGovernorates } from '../../hooks/useGovernorates'
import { ROUTES } from '../../constants/routes'
import Button from '../ui/Button'
import { parseProductImages } from '../../shared/api/services/photoService'
import { formatDate } from '../../utils/format'

const isFixedMode = (mode) => mode === 1 || mode === 'Fixed'
const isNegotiableMode = (mode) => mode === 2 || mode === 'Negotiable'

/**
 * ONE rule for how a product is sold, used by the badge, the filter and the actions.
 * 'fixed' = a price the buyer can request an order at; 'negotiable' = structured offers; 'onRequest' = no usable price.
 */
export function getPricing(product) {
  const hasPrice = Number(product.unitPrice) > 0
  const modeKnown = product.pricingMode !== undefined && product.pricingMode !== null
  const isNegotiable = isNegotiableMode(product.pricingMode)
  const isFixed = hasPrice && !isNegotiable && (modeKnown ? isFixedMode(product.pricingMode) : true)
  const kind = isFixed ? 'fixed' : isNegotiable ? 'negotiable' : 'onRequest'
  return { hasPrice, isFixed, isNegotiable, kind }
}

export const productName = (p, isAr) => (isAr ? p.nameAr || p.nameEn : p.nameEn || p.nameAr)
export const categoryLabel = (p, isAr) =>
  isAr ? p.categoryNameAr || p.categoryNameEn : p.categoryNameEn || p.categoryNameAr

const BADGE = {
  fixed: ['marketplace.fixedPrice', 'text-emerald-700 bg-emerald-50 border-emerald-200'],
  negotiable: ['supplierProducts.negotiable', 'text-amber-700 bg-amber-50 border-amber-200'],
  onRequest: ['supplierProducts.priceOnRequest', 'text-slate-600 bg-slate-100 border-slate-200'],
}

export function PricingBadge({ product }) {
  const { t } = useTranslation()
  const [key, cls] = BADGE[getPricing(product).kind]
  return <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full border shrink-0 ${cls}`}>{t(key)}</span>
}

export function SpecChips({ rows }) {
  if (!rows?.length) return null
  return (
    <ul className="flex flex-wrap gap-1.5" data-testid="spec-chips">
      {rows.map((r) => (
        <li key={r.key} className="text-[11px] bg-slate-50 border border-slate-200 rounded-full px-2 py-0.5 text-slate-600">
          <span className="text-slate-400">{r.label}: </span>
          <span className="font-semibold text-[#06245B]">{r.value}</span>
        </li>
      ))}
    </ul>
  )
}

/** Supplier line with ONLY the public fields: name, verified badge, area, rating (no contact data before the PO is confirmed). */
export function SupplierLine({ product, isAr, linked = true }) {
  const { t } = useTranslation()
  const { place } = useGovernorates(isAr)
  const location = place([product.supplierCity, product.supplierGovernorate].filter(Boolean).join(', '))
  const rating = Number(product.supplierRating)
  if (!product.supplierCompanyName) return null
  const name = (
    <>
      <Building2 size={13} className="text-[#1266D6] shrink-0" />
      <span className="truncate">{product.supplierCompanyName}</span>
    </>
  )
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
      {linked ? (
        <Link
          to={`/suppliers/${product.supplierCompanyId}`}
          className="inline-flex items-center gap-1.5 min-w-0 text-[#06245B] hover:text-[#1266D6] hover:underline font-semibold"
          title={t('marketplace.viewSupplierProfile')}
        >
          {name}
        </Link>
      ) : (
        <span className="inline-flex items-center gap-1.5 min-w-0 text-[#06245B] font-semibold">{name}</span>
      )}
      {product.supplierIsVerified && (
        <span className="inline-flex items-center gap-0.5 text-emerald-700 font-semibold">
          <ShieldCheck size={12} />
          {t('sidebar.verified')}
        </span>
      )}
      {rating > 0 && (
        <span className="inline-flex items-center gap-0.5 font-semibold text-amber-600" data-testid="supplier-rating">
          <Star size={12} className="fill-current" />
          {rating.toFixed(1)}
        </span>
      )}
      {location && <span className="text-slate-400">{location}</span>}
    </div>
  )
}

/** Price block: price with "/ unit" and its last-updated date (the date is never hidden for listed prices). */
export function PriceBlock({ product, isAr }) {
  const { t } = useTranslation()
  const fmt = useFormat()
  const unitLabel = useUnitLabel()
  const { hasPrice, kind } = getPricing(product)
  const unit = unitLabel(product.unit)
  return (
    <div>
      <div className="p-3 bg-[#EAF4FF]/50 rounded-2xl border border-[#1266D6]/10 flex items-center justify-between gap-2">
        <span className="text-xs text-slate-500">
          {kind === 'fixed' ? t('marketplace.unitPrice') : t('marketplace.pricing2')}
        </span>
        {hasPrice && kind !== 'negotiable' ? (
          <span className="font-extrabold text-[#06245B] text-base text-end">
            {fmt.currency(product.unitPrice, product.currency)}
            {unit && <span className="font-normal text-xs text-slate-400"> / {unit}</span>}
          </span>
        ) : (
          <span className="text-xs font-bold text-amber-700">
            {kind === 'negotiable' ? t('marketplace.sendYourOffer') : t('supplierProducts.priceOnRequest')}
          </span>
        )}
      </div>
      {kind === 'fixed' && product.priceUpdatedAtUtc && (
        <p className="mt-1 text-[11px] text-slate-400" data-testid="price-updated">
          {t('marketplace.priceUpdated', { date: formatDate(product.priceUpdatedAtUtc, isAr ? 'ar' : 'en') })}
        </p>
      )}
    </div>
  )
}

export function MoqLeadTime({ product }) {
  const { t } = useTranslation()
  const fmt = useFormat()
  const unitLabel = useUnitLabel()
  const unit = unitLabel(product.unit)
  return (
    <div className="text-xs text-slate-400 space-y-0.5">
      {product.minimumOrderQuantity > 0 && (
        <div>
          {t('supplierProducts.moq2')}
          <strong className="text-slate-700 font-semibold">
            {fmt.number(product.minimumOrderQuantity)} {unit}
          </strong>
        </div>
      )}
      {product.deliveryLeadTimeDays > 0 && (
        <div className="text-[11px]">
          {t('marketplace.leadTimeDeliveryleadtimedaysDays', { deliveryLeadTimeDays: product.deliveryLeadTimeDays })}
        </div>
      )}
    </div>
  )
}

/**
 * Actions per viewer. guest → log in; unverified → verification prompt (via onBuy/onNegotiate → useRequireVerified);
 * own product → "your product"; supplier / admin → view only. No "Request a quote" button exists on purpose.
 */
export function ProductActions({ product, actionState, ownCompanyId, onNegotiate, onBuy, size = 'xs' }) {
  const { t } = useTranslation()
  const { isFixed, isNegotiable } = getPricing(product)
  const isOwn = ownCompanyId && ownCompanyId === product.supplierCompanyId
  if (isOwn) {
    return (
      <span className="text-[11px] font-semibold text-slate-500 bg-slate-100 px-2 py-1 rounded-md">
        {t('marketplace.yourProduct')}
      </span>
    )
  }
  if (actionState === 'buyer') {
    return (
      <>
        {onNegotiate && isNegotiable && (
          <Button variant="outline" size={size} icon={<Handshake size={13} />} onClick={() => onNegotiate(product)}>
            {t('marketplace.makeOffer')}
          </Button>
        )}
        {onBuy && isFixed && (
          <Button variant="primary" size={size} onClick={() => onBuy(product)}>
            {t('marketplace.requestOrder')}
          </Button>
        )}
      </>
    )
  }
  if (actionState === 'unverified') {
    return (
      <Link
        to={ROUTES.VERIFICATION}
        className="text-[11px] font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 px-2 py-1 rounded-md"
      >
        {t('marketplace.verifyYourCompanyTo')}
      </Link>
    )
  }
  if (actionState === 'guest') {
    return (
      <Link
        to="/login"
        className="text-[11px] font-bold text-[#1266D6] bg-blue-50 hover:bg-blue-100 px-2 py-1 rounded-md"
      >
        {t('marketplace.logInToBuy')}
      </Link>
    )
  }
  return <span className="text-[11px] text-slate-400 italic">{t('marketplace.viewOnly')}</span>
}

/** The marketplace card; also used as the live preview in the product form and on "my products". */
const ProductCard = memo(function ProductCard({
  product,
  isAr,
  actionState,
  ownCompanyId,
  onNegotiate,
  onBuy,
  specRows,
  preview = false,
  footerExtra = null,
}) {
  const category = categoryLabel(product, isAr)
  const name = productName(product, isAr)
  const image = parseProductImages(product.imageUrlsJson)[0]
  const to = ROUTES.PRODUCT_DETAIL(product.id)
  const Wrap = preview || !product.id ? 'div' : Link

  return (
    <article className="bg-white rounded-3xl border border-slate-200/80 overflow-hidden hover:border-[#1266D6] hover:shadow-md transition-all duration-200 flex flex-col group h-full">
      <Wrap {...(Wrap === Link ? { to, tabIndex: -1, 'aria-hidden': true } : {})} className="relative block aspect-[4/3] bg-slate-100 overflow-hidden">
        {image ? (
          <img src={image} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover" />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center text-slate-300" data-testid="image-placeholder">
            <Package size={40} />
          </div>
        )}
      </Wrap>

      <div className="p-5 flex flex-col gap-3 flex-1">
        <div className="flex items-center justify-between gap-2">
          {category ? (
            <span className="text-xs font-bold text-[#1266D6] bg-blue-50 px-2.5 py-0.5 rounded-full border border-blue-100 truncate">
              {category}
            </span>
          ) : (
            <span />
          )}
          <PricingBadge product={product} />
        </div>

        <h3 className="font-bold text-[#06245B] text-base leading-snug group-hover:text-[#1266D6] transition-colors line-clamp-2">
          {preview || !product.id ? name : <Link to={to} className="hover:underline">{name}</Link>}
        </h3>

        <SupplierLine product={product} isAr={isAr} linked={!preview} />
        <SpecChips rows={specRows} />
        <PriceBlock product={product} isAr={isAr} />

        <div className="mt-auto pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <MoqLeadTime product={product} />
          <div className="flex items-center gap-2 flex-wrap">
            {preview ? null : (
              <ProductActions
                product={product}
                actionState={actionState}
                ownCompanyId={ownCompanyId}
                onNegotiate={onNegotiate}
                onBuy={onBuy}
              />
            )}
          </div>
        </div>
        {footerExtra}
      </div>
    </article>
  )
})

export default ProductCard
