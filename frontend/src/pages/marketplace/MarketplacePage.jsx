import SpecFilters, { filterFieldsOf, migrateLegacySpecParams, specValuesOf } from '../../components/catalog/SpecFilters'
import { useState, useMemo, useEffect, useCallback, memo } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, keepPreviousData } from '@tanstack/react-query'
import { useFormat } from '../../hooks/useFormat'
import {
  Search,
  Package,
  Layers,
  Filter,
  Handshake,
  Building2,
  Info,
  PlusCircle,
  AlertCircle,
  X,
} from 'lucide-react'
import { catalogService } from '../../shared/api/services/catalogService'
import { useTranslation, getTranslation } from '../../hooks/useTranslation'
import { useUnitLabel } from '../../hooks/useLabels'
import { usePermissions } from '../../hooks/usePermissions'
import { useAuthStore } from '../../store/authStore'
import { ROUTES } from '../../constants/routes'
import Input from '../../components/ui/Input'
import Button from '../../components/ui/Button'
import EmptyState from '../../components/ui/EmptyState'
import { useRequireVerified } from '../../hooks/useRequireVerified'
import DirectPurchaseModal from '../../components/catalog/DirectPurchaseModal'
import ProductImages from '../../components/catalog/ProductImages'
import { parseProductImages } from '../../shared/api/services/photoService'
import NegotiationOfferModal from '../../components/negotiations/NegotiationOfferModal'
import { useFeatureFlags, FEATURES } from '../../hooks/useFeatureFlags'
import { formatDate } from '../../utils/format'
import { useGovernorates } from '../../hooks/useGovernorates'
import ClosedSectorPanel, { ComingSoonBadge } from '../../components/sector/ClosedSectorPanel'

const FETCH_SIZE = 100 // أقصى عدد منتجات بيتحمّل من السيرفر في الطلب
const PAGE_STEP = 12 // عدد البطاقات المعروضة في كل "عرض المزيد"

const PRICING_FILTERS = ['ALL', 'FIXED', 'NEGOTIABLE']

/* ----------------------------- helpers ----------------------------- */

function useDebounced(value, delay = 350) {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(id)
  }, [value, delay])
  return debounced
}

const isFixedMode = (mode) => mode === 1 || mode === 'Fixed'

// مصدر واحد لتعريف نمط التسعير (يستخدمه الفلتر والبطاقة)
export function getPricing(product) {
  const hasPrice = Number(product.unitPrice) > 0
  const modeKnown = product.pricingMode !== undefined && product.pricingMode !== null
  const isFixed = hasPrice && (modeKnown ? isFixedMode(product.pricingMode) : true)
  // Negotiation is offered only on products the supplier marked as negotiable (the API enforces the same).
  const isNegotiable = product.pricingMode === 2 || product.pricingMode === 'Negotiable'
  return { hasPrice, isFixed, isNegotiable }
}

const productName = (p, isAr) => (isAr ? p.nameAr || p.nameEn : p.nameEn || p.nameAr)
const categoryLabel = (p, isAr) => (isAr ? p.categoryNameAr || p.categoryNameEn : p.categoryNameEn || p.categoryNameAr)


/* --------------------------- small components --------------------------- */

function FilterPill({ active, onClick, activeClass, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`px-3 py-1.5 rounded-full text-xs font-bold transition-colors ${
        active ? activeClass : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
      }`}
    >
      {children}
    </button>
  )
}

function ProductCardSkeleton() {
  return (
    <div className="bg-white rounded-3xl border border-slate-200/80 p-5 space-y-4 animate-pulse">
      <div className="h-5 w-28 bg-slate-200 rounded" />
      <div className="h-6 w-3/4 bg-slate-200 rounded" />
      <div className="h-14 bg-slate-100 rounded-2xl" />
      <div className="h-8 bg-slate-200 rounded" />
    </div>
  )
}

const ProductCard = memo(function ProductCard({
  product,
  isAr,
  actionState,
  ownCompanyId,
  onNegotiate,
  onBuy,
}) {
  const { t } = useTranslation()
  const fmt = useFormat()
  const { hasPrice, isFixed, isNegotiable } = getPricing(product)
  const lang = isAr ? 'ar' : 'en'
  const name = productName(product, isAr)
  const category = categoryLabel(product, isAr)
  const unitLabel = useUnitLabel()
  const { place } = useGovernorates(isAr)
  const unit = unitLabel(product.unit)
  const location = place([product.supplierCity, product.supplierGovernorate].filter(Boolean).join(', '))
  const description =
    product.specifications || (isAr ? product.descriptionAr : product.descriptionEn)
  const isOwn = ownCompanyId && ownCompanyId === product.supplierCompanyId

  return (
    <article className="bg-white rounded-3xl border border-slate-200/80 p-5 hover:border-[#1266D6] hover:shadow-md transition-all duration-200 flex flex-col justify-between group h-full">
      <div>
        <ProductImages images={parseProductImages(product.imageUrlsJson)} className="mb-3" />
        <div className="flex items-center justify-between gap-2 mb-3">
          {category ? (
            <span className="text-xs font-bold text-[#1266D6] bg-blue-50 px-2.5 py-0.5 rounded-full border border-blue-100 truncate">
              {category}
            </span>
          ) : (
            <span />
          )}
          {isFixed ? (
            <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200 shrink-0">
              {t('marketplace.fixedPrice')}
            </span>
          ) : (
            <span className="text-xs font-bold text-amber-700 bg-amber-50 px-2.5 py-0.5 rounded-full border border-amber-200 shrink-0">
              {t('supplierProducts.negotiable')}
            </span>
          )}
        </div>

        {product.supplierCompanyName && (
          <div className="mb-2 flex items-center justify-between gap-2 text-xs bg-slate-50 px-2.5 py-1.5 rounded-xl border border-slate-200">
            <Link
              to={`/suppliers/${product.supplierCompanyId}`}
              className="flex items-center gap-1.5 text-[#06245B] hover:text-[#1266D6] hover:underline font-semibold truncate"
              title={t('marketplace.viewSupplierProfile')}
            >
              <Building2 size={13} className="text-[#1266D6] shrink-0" />
              <span className="truncate">{product.supplierCompanyName}</span>
            </Link>
            {location && <span className="text-[10px] text-slate-500 shrink-0">{location}</span>}
          </div>
        )}

        <h3 className="font-bold text-[#06245B] text-base leading-snug group-hover:text-[#1266D6] transition-colors mb-2">
          {name}
        </h3>

        <div className="mb-3 p-3 bg-[#EAF4FF]/50 rounded-2xl border border-[#1266D6]/10 flex items-center justify-between gap-2">
          <span className="text-xs text-slate-500">
            {isFixed ? (t('marketplace.unitPrice')) : t('marketplace.pricing2')}
          </span>
          {hasPrice ? (
            <span className="font-extrabold text-[#06245B] text-base text-end">
              {fmt.currency(product.unitPrice, product.currency)}
              {unit && <span className="font-normal text-xs text-slate-400"> / {unit}</span>}
            </span>
          ) : (
            <span className="text-xs font-bold text-amber-700">
              {t('supplierProducts.priceOnRequest')}
            </span>
          )}
        </div>
        {hasPrice && product.priceUpdatedAtUtc && (
          <p className="-mt-2 mb-3 text-[11px] text-slate-400" data-testid="price-updated">
            {getTranslation('marketplace.priceUpdated', lang).replace('{date}', formatDate(product.priceUpdatedAtUtc, lang))}
          </p>
        )}

        {description && (
          <p className="text-xs text-slate-500 leading-relaxed mb-4 line-clamp-3 p-3 rounded-2xl bg-slate-50 border border-slate-100">
            {description}
          </p>
        )}
      </div>

      <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="text-xs text-slate-400">
          {product.minimumOrderQuantity > 0 && (
            <div>
              {t('supplierProducts.moq2')}
              <strong className="text-slate-700 font-semibold">
                {fmt.number(product.minimumOrderQuantity)} {unit}
              </strong>
            </div>
          )}
          {product.deliveryLeadTimeDays > 0 && (
            <div className="text-[10px]">
              {t('marketplace.leadTimeDeliveryleadtimedaysDays', { deliveryLeadTimeDays: product.deliveryLeadTimeDays })}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {isOwn ? (
            <span className="text-[11px] font-semibold text-slate-500 bg-slate-100 px-2 py-1 rounded-md">
              {t('marketplace.yourProduct')}
            </span>
          ) : actionState === 'buyer' ? (
            <>
              {onNegotiate && isNegotiable && (
                <Button
                  variant="outline"
                  size="xs"
                  icon={<Handshake size={13} />}
                  onClick={() => onNegotiate(product)}
                >
                  {getTranslation('marketplace.makeOffer', isAr ? 'ar' : 'en')}
                </Button>
              )}
              {isFixed && onBuy && (
                <Button
                  variant="primary"
                  size="xs"
                  onClick={() => onBuy(product)}
                >
                  {getTranslation('marketplace.requestOrder', isAr ? 'ar' : 'en')}
                </Button>
              )}
            </>
          ) : actionState === 'unverified' ? (
            <Link
              to={ROUTES.VERIFICATION}
              className="text-[11px] font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 px-2 py-1 rounded-md"
            >
              {t('marketplace.verifyYourCompanyTo')}
            </Link>
          ) : actionState === 'guest' ? (
            <Link
              to="/login"
              className="text-[11px] font-bold text-[#1266D6] bg-blue-50 hover:bg-blue-100 px-2 py-1 rounded-md"
            >
              {t('marketplace.logInToBuy')}
            </Link>
          ) : (
            <span className="text-[11px] text-slate-400 italic">
              {t('marketplace.viewOnly')}
            </span>
          )}
        </div>
      </div>
    </article>
  )
})

/* ------------------------------- page ------------------------------- */

export default function MarketplacePage() {
  const { language, t } = useTranslation()
  const isAr = language === 'ar'
  const navigate = useNavigate()
  const user = useAuthStore((s) => s.user)
  const { isBuyer, isSupplier, isSystemAdmin } = usePermissions()

  // الفلاتر في الرابط (Refresh / رجوع / مشاركة الرابط)
  const [params, setParams] = useSearchParams()
  const categoryId = params.get('cat') || undefined
  const pricingParam = params.get('pricing')
  const pricing = PRICING_FILTERS.includes(pricingParam) ? pricingParam : 'ALL'
  // Spec filters live in the URL as spec.<key>, spec.<key>.min, spec.<key>.max (older links used material / gsmMin / gsmMax)
  const specFilter = useMemo(() => {
    const legacy = migrateLegacySpecParams(params)
    return specValuesOf(legacy || params)
  }, [params])
  const specFilterKey = JSON.stringify(specFilter)

  const updateParams = useCallback(
    (patch) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)))
          return next
        },
        { replace: true }
      )
    },
    [setParams]
  )

  // Choosing another category clears the spec filters (they belong to the previous sector's template)
  const chooseCategory = useCallback(
    (id) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          Array.from(next.keys()).filter((k) => k.startsWith('spec.')).forEach((k) => next.delete(k))
          if (id) next.set('cat', id)
          else next.delete('cat')
          return next
        },
        { replace: true }
      )
    },
    [setParams]
  )

  const [searchInput, setSearchInput] = useState(params.get('q') || '')
  const debouncedSearch = useDebounced(searchInput.trim())
  useEffect(() => {
    updateParams({ q: debouncedSearch })
  }, [debouncedSearch, updateParams])

  // Older links (material / gsmMin / gsmMax) are rewritten to the generic spec.* names once
  useEffect(() => {
    const migrated = migrateLegacySpecParams(params)
    if (migrated) setParams(migrated, { replace: true })
  }, [params, setParams])
  // (declared after the search effect on purpose: both write the URL, and this one must win on the first render)

  const [visibleCount, setVisibleCount] = useState(PAGE_STEP)
  useEffect(() => {
    setVisibleCount(PAGE_STEP)
  }, [categoryId, pricing, debouncedSearch, specFilterKey])

  const [purchasingProduct, setPurchasingProduct] = useState(null)
  const [negotiatingProduct, setNegotiatingProduct] = useState(null)

  const fmt = useFormat()

  const { requireVerified } = useRequireVerified()
  const handleBuy = useCallback((product) => { if (requireVerified()) setPurchasingProduct(product) }, [requireVerified])
  const handleNegotiate = useCallback((product) => { if (requireVerified()) setNegotiatingProduct(product) }, [requireVerified])

  // Buy / negotiate actions only when their feature flags are ON (the API enforces the same).
  const { isEnabled } = useFeatureFlags()
  const canBuy = isEnabled(FEATURES.DIRECT_PURCHASE)
  const canNegotiate = isEnabled(FEATURES.PRODUCT_NEGOTIATION)

  // القطاعات
  const { data: apiCategories } = useQuery({
    queryKey: ['catalog', 'categories'],
    queryFn: () => catalogService.getCategories(),
    staleTime: 60_000,
  })
  const { data: sectorTemplates } = useQuery({
    queryKey: ['catalog', 'sector-templates', 'public'],
    queryFn: () => catalogService.getSectorTemplates(),
    staleTime: 5 * 60_000,
  })
  // The sector of the chosen category (a sector is a root category); its template drives the filters.
  const selectedSectorId = useMemo(() => {
    const byId = new Map((apiCategories || []).map((c) => [c.id, c]))
    let cur = byId.get(categoryId)
    for (let i = 0; cur?.parentCategoryId && i < 32; i++) cur = byId.get(cur.parentCategoryId)
    return cur?.id
  }, [apiCategories, categoryId])
  const specFields = useMemo(() => filterFieldsOf(sectorTemplates, selectedSectorId), [sectorTemplates, selectedSectorId])
  const closedSector = (apiCategories || []).find((c) => c.id === categoryId && c.isOpen === false)
  const categories = useMemo(
    () =>
      (apiCategories || []).filter((c) =>
        (c.isMarketplaceAllowed ?? true)
      ),
    [apiCategories]
  )

  // المنتجات
  const {
    data: productsData,
    isLoading,
    isError,
    isFetching,
    refetch,
  } = useQuery({
    queryKey: ['catalog', 'products', { categoryId, q: debouncedSearch, spec: specFilter }],
    queryFn: () =>
      catalogService.getProducts({
        categoryId,
        searchTerm: debouncedSearch || undefined,
        ...specFilter,
        pageNumber: 1,
        pageSize: FETCH_SIZE,
      }),
    staleTime: 30_000,
    enabled: !closedSector,
    placeholderData: keepPreviousData,
  })

  const loadedItems = productsData?.items
  const filteredProducts = useMemo(() => {
    const list = loadedItems || []
    if (pricing === 'FIXED') return list.filter((p) => getPricing(p).isFixed)
    if (pricing === 'NEGOTIABLE') return list.filter((p) => !getPricing(p).isFixed)
    return list
  }, [loadedItems, pricing])

  const visibleProducts = filteredProducts.slice(0, visibleCount)
  const isTruncatedByServer =
    productsData?.totalCount != null && productsData.totalCount > (loadedItems?.length || 0)

  const actionState = !user
    ? 'guest'
    : isSystemAdmin
      ? 'admin'
      : isSupplier
        ? 'supplier'
        : isBuyer
          ? 'buyer' // unverified buyers see the buttons too; clicking opens the verification prompt
          : 'none'

  const resetFilters = () => {
    setSearchInput('')
    setParams({}, { replace: true })
  }
  const hasActiveFilters = !!(categoryId || debouncedSearch || pricing !== 'ALL' || Object.keys(specFilter).length > 0)

  const categoryOptions = [
    { id: undefined, label: t('marketplace.allCategories') },
    ...categories.map((c) => ({ id: c.id, label: isAr ? c.nameAr : c.nameEn || c.nameAr, closed: c.isOpen === false })),
  ]

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/80 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
          <div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 text-[#1266D6] text-xs font-bold mb-2">
              <Layers size={14} />
              <span>{t('marketplace.industrialMarketplace')}</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#06245B] tracking-tight">
              {t('marketplace.rawMaterialsProductsMarketplace')}
            </h1>
            <p className="text-sm text-slate-500 mt-1 max-w-2xl">
              {t('marketplace.browseVerifiedSupplierProducts')}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {isSupplier && (
              <Button
                as={Link}
                to="/catalog/my-products"
                variant="outline"
                size="md"
                icon={<PlusCircle size={18} />}
              >
                {t('marketplace.myListedProducts')}
              </Button>
            )}
            {isBuyer && (
              <Button
                as={Link}
                to="/rfqs/create"
                variant="primary"
                size="md"
                icon={<PlusCircle size={18} />}
              >
                {t('marketplace.createRfq')}
              </Button>
            )}
          </div>
        </div>

        <div className="space-y-3">
          <div className="relative">
            <Input
              aria-label={t('marketplace.searchProducts')}
              placeholder={
                t('marketplace.searchByProductName')
              }
              startIcon={<Search size={18} className="text-[#1266D6]" />}
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="w-full text-base"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                aria-label={t('supplierProducts.clearSearch')}
                className="absolute end-3 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-slate-400 hover:text-slate-600 bg-slate-100"
              >
                <X size={14} />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 pt-1 flex-wrap">
            <span className="text-xs text-slate-400 font-bold">
              {t('marketplace.pricing')}
            </span>
            <FilterPill
              active={pricing === 'ALL'}
              onClick={() => updateParams({ pricing: null })}
              activeClass="bg-[#06245B] text-white"
            >
              {t('common.all')}
            </FilterPill>
            <FilterPill
              active={pricing === 'FIXED'}
              onClick={() => updateParams({ pricing: 'FIXED' })}
              activeClass="bg-blue-600 text-white"
            >
              {getTranslation('marketplace.fixedPriceFilter', isAr ? 'ar' : 'en')}
            </FilterPill>
            <FilterPill
              active={pricing === 'NEGOTIABLE'}
              onClick={() => updateParams({ pricing: 'NEGOTIABLE' })}
              activeClass="bg-amber-600 text-white"
            >
              {t('supplierProducts.negotiable')}
            </FilterPill>
          </div>
          <SpecFilters fields={specFields} value={specFilter} FilterPill={FilterPill} onChange={updateParams} />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Categories: chips on mobile, sidebar on desktop */}
        <nav
          aria-label={t('marketplace.industrySectors')}
          className="lg:hidden -mx-1 overflow-x-auto"
        >
          <div className="flex gap-2 px-1 pb-1 w-max">
            {categoryOptions.map((opt) => (
              <FilterPill
                key={opt.id ?? 'all'}
                active={categoryId === opt.id}
                onClick={() => chooseCategory(opt.id)}
                activeClass="bg-[#06245B] text-white"
              >
                {opt.label}{opt.closed && <ComingSoonBadge className="ms-1.5" />}
              </FilterPill>
            ))}
          </div>
        </nav>

        <aside className="hidden lg:block lg:col-span-1">
          <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs sticky top-24">
            <h3 className="font-bold text-[#06245B] text-base flex items-center gap-2 mb-4 pb-3 border-b border-slate-100">
              <Filter size={18} className="text-[#1266D6]" />
              <span>{t('marketplace.industrySectors')}</span>
            </h3>

            <ul className="space-y-1.5 text-sm">
              {categoryOptions.map((opt) => {
                const selected = categoryId === opt.id
                return (
                  <li key={opt.id ?? 'all'}>
                    <button
                      type="button"
                      onClick={() => chooseCategory(opt.id)}
                      aria-current={selected ? 'true' : undefined}
                      className={`w-full text-start px-3.5 py-2.5 rounded-2xl transition-colors font-semibold ${
                        selected
                          ? 'bg-[#EAF4FF] text-[#06245B] font-bold'
                          : 'text-slate-600 hover:bg-[#F4F7FB] hover:text-[#06245B]'
                      }`}
                    >
                      <span className="truncate block">{opt.label}{opt.closed && <ComingSoonBadge className="ms-1.5" />}</span>
                    </button>
                  </li>
                )
              })}
            </ul>

            <div className="mt-6 p-4 rounded-2xl bg-slate-50 border border-slate-100 text-xs text-slate-500 space-y-1.5">
              <div className="flex items-center gap-1.5 font-bold text-[#06245B]">
                <Info size={14} className="text-[#1266D6]" />
                <span>{t('marketplace.procurementAssurance')}</span>
              </div>
              <p className="leading-relaxed">
                {t('marketplace.productsComeFromVerified')}
              </p>
            </div>
          </div>
        </aside>

        {/* Products */}
        <section className="lg:col-span-3" aria-busy={isFetching}>
          {closedSector ? (
            <ClosedSectorPanel sector={{ id: closedSector.id, code: closedSector.code, name: isAr ? closedSector.nameAr : closedSector.nameEn || closedSector.nameAr }} />
          ) : (<>
          {!isLoading && !isError && (
            <p className="text-xs text-slate-500 mb-3" aria-live="polite">
              {t('supplierProducts.countProducts', { count: fmt.number(filteredProducts.length) })}
              {isFetching && <span className="ms-2 text-slate-400">{t('marketplace.updating')}</span>}
            </p>
          )}

          {isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[1, 2, 3, 4].map((i) => (
                <ProductCardSkeleton key={i} />
              ))}
            </div>
          ) : isError ? (
            <div className="bg-white rounded-3xl p-12 border border-red-200 text-center space-y-4">
              <AlertCircle size={36} className="mx-auto text-red-500" />
              <p className="text-sm text-slate-600">
                {t('marketplace.couldNotLoadProducts')}
              </p>
              <Button variant="outline" size="sm" onClick={() => refetch()}>
                {t('myOffers.retry')}
              </Button>
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="bg-white rounded-3xl p-12 border border-slate-200/80 text-center">
              <EmptyState
                icon={Package}
                title={t('marketplace.noProductsFound')}
                description={
                  hasActiveFilters
                    ? t('marketplace.tryAdjustingYourSearch')
                    : t('marketplace.suppliersHaveNotListed')
                }
                action={
                  hasActiveFilters && (
                    <Button variant="outline" size="sm" onClick={resetFilters}>
                      {t('marketplace.resetFilters')}
                    </Button>
                  )
                }
              />
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {visibleProducts.map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    isAr={isAr}
                    actionState={actionState}
                    ownCompanyId={user?.company?.id}
                    onNegotiate={canNegotiate ? handleNegotiate : undefined}
                    onBuy={canBuy ? handleBuy : undefined}
                  />
                ))}
              </div>

              {visibleCount < filteredProducts.length && (
                <div className="mt-6 text-center">
                  <Button variant="outline" onClick={() => setVisibleCount((c) => c + PAGE_STEP)}>
                    {t('marketplace.showMore')}
                  </Button>
                </div>
              )}

              {isTruncatedByServer && (
                <p className="mt-4 text-center text-xs text-slate-400">
                  {t('marketplace.showingTheFirstFetch', { FETCH_SIZE })}
                </p>
              )}
            </>
          )}
          </>)}
        </section>
      </div>

      <DirectPurchaseModal
        isOpen={!!purchasingProduct}
        onClose={() => setPurchasingProduct(null)}
        product={purchasingProduct}
        onSuccess={(dealId) => {
          setPurchasingProduct(null)
          navigate(dealId ? `/deals/${dealId}` : '/deals')
        }}
      />

      <NegotiationOfferModal
        isOpen={!!negotiatingProduct}
        onClose={() => setNegotiatingProduct(null)}
        product={negotiatingProduct}
        onSuccess={(negId) => {
          setNegotiatingProduct(null)
          navigate(`/negotiations/${negId}`)
        }}
      />
    </div>
  )
}