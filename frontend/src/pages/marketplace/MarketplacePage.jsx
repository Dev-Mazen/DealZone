import SpecFilters, { filterFieldsOf, migrateLegacySpecParams, specValuesOf } from '../../components/catalog/SpecFilters'
import { useState, useMemo, useEffect, useCallback } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useInfiniteQuery, keepPreviousData } from '@tanstack/react-query'
import { useFormat } from '../../hooks/useFormat'
import {
  Search,
  Package,
  Layers,
  Filter,
  SlidersHorizontal,
  PlusCircle,
  AlertCircle,
  X,
} from 'lucide-react'
import { catalogService } from '../../shared/api/services/catalogService'
import { useTranslation } from '../../hooks/useTranslation'
import { usePermissions } from '../../hooks/usePermissions'
import { useAuthStore } from '../../store/authStore'
import Input from '../../components/ui/Input'
import Button from '../../components/ui/Button'
import EmptyState from '../../components/ui/EmptyState'
import { useRequireVerified } from '../../hooks/useRequireVerified'
import DirectPurchaseModal from '../../components/catalog/DirectPurchaseModal'
import ProductCard, { getPricing } from '../../components/catalog/ProductCard'
import { specRowsOf } from '../../components/catalog/productSpecs'
import NegotiationOfferModal from '../../components/negotiations/NegotiationOfferModal'
import { useFeatureFlags, FEATURES } from '../../hooks/useFeatureFlags'
import ClosedSectorPanel, { ComingSoonBadge } from '../../components/sector/ClosedSectorPanel'

export { getPricing }

const PAGE_SIZE = 12 // products per server page ("show more" asks for the next page)
const SPEC_CHIPS_ON_CARD = 4

const PRICING_FILTERS = ['ALL', 'FIXED', 'NEGOTIABLE']
// Server values of ProductPricingMode (Fixed = 1, Negotiable = 2)
const PRICING_MODE = { FIXED: 1, NEGOTIABLE: 2 }
const SORTS = {
  newest: { sortBy: 'created', sortDescending: true },
  priceAsc: { sortBy: 'price', sortDescending: false },
  priceDesc: { sortBy: 'price', sortDescending: true },
}
const SORT_KEYS = Object.keys(SORTS)

/** The /catalog/products query for the current filters: pricing, sort and paging are done by the server. */
export function buildProductQuery({ categoryId, search, pricing = 'ALL', sort = 'newest', spec = {}, pageNumber = 1, pageSize = PAGE_SIZE }) {
  return {
    categoryId,
    searchTerm: search || undefined,
    pricingMode: PRICING_MODE[pricing],
    ...(SORTS[sort] || SORTS.newest),
    ...spec,
    pageNumber,
    pageSize,
  }
}

/* ----------------------------- helpers ----------------------------- */

function useDebounced(value, delay = 350) {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(id)
  }, [value, delay])
  return debounced
}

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
    <div className="bg-white rounded-3xl border border-slate-200/80 overflow-hidden animate-pulse">
      <div className="aspect-[4/3] bg-slate-200" />
      <div className="p-5 space-y-3">
        <div className="h-5 w-28 bg-slate-200 rounded" />
        <div className="h-6 w-3/4 bg-slate-200 rounded" />
        <div className="h-14 bg-slate-100 rounded-2xl" />
        <div className="h-8 bg-slate-200 rounded" />
      </div>
    </div>
  )
}

const HOW_STEPS = ['step1', 'step2', 'step3', 'step4', 'step5', 'step6', 'step7']

/** "How ordering works": the real order flow. DealZone records the deal; it never holds the buyer's money. */
function HowOrderingWorks({ className = '' }) {
  const { t } = useTranslation()
  return (
    <div className={`p-4 rounded-2xl bg-slate-50 border border-slate-100 text-xs text-slate-500 ${className}`}>
      <p className="font-bold text-[#06245B] mb-2">{t('marketplace.how.title')}</p>
      <ol className="list-decimal ps-4 space-y-1 leading-relaxed">
        {HOW_STEPS.map((k) => (
          <li key={k}>{t(`marketplace.how.${k}`)}</li>
        ))}
      </ol>
      <p className="mt-2 text-[11px] text-slate-400">{t('marketplace.how.note')}</p>
    </div>
  )
}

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
  const sortParam = params.get('sort')
  const sort = SORT_KEYS.includes(sortParam) ? sortParam : 'newest'
  // Spec filters live in the URL as spec.<key>, spec.<key>.min, spec.<key>.max (older links used material / gsmMin / gsmMax)
  const specFilter = useMemo(() => {
    const legacy = migrateLegacySpecParams(params)
    return specValuesOf(legacy || params)
  }, [params])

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

  const [filtersOpen, setFiltersOpen] = useState(false)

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

  // Products: pricing, sort and paging are done by the server, so the count and the order are real.
  const {
    data: productsData,
    isLoading,
    isError,
    isFetching,
    isFetchingNextPage,
    hasNextPage,
    fetchNextPage,
    refetch,
  } = useInfiniteQuery({
    queryKey: ['catalog', 'products', { categoryId, q: debouncedSearch, pricing, sort, spec: specFilter }],
    queryFn: ({ pageParam }) =>
      catalogService.getProducts(
        buildProductQuery({ categoryId, search: debouncedSearch, pricing, sort, spec: specFilter, pageNumber: pageParam })
      ),
    initialPageParam: 1,
    getNextPageParam: (last) => (last?.pageNumber < last?.totalPages ? last.pageNumber + 1 : undefined),
    staleTime: 30_000,
    enabled: !closedSector,
    placeholderData: keepPreviousData,
  })

  const products = useMemo(() => (productsData?.pages || []).flatMap((pg) => pg.items || []), [productsData])
  const totalCount = productsData?.pages?.[0]?.totalCount ?? products.length

  const actionState = !user
    ? 'guest'
    : isSystemAdmin
      ? 'admin'
      : isSupplier
        ? 'supplier'
        : isBuyer
          ? 'buyer' // unverified buyers see the buttons too; clicking opens the verification prompt
          : 'none'

  // Clear everything except the sort order
  const resetFilters = () => {
    setSearchInput('')
    setParams(sortParam ? { sort: sortParam } : {}, { replace: true })
  }
  const hasActiveFilters = !!(categoryId || debouncedSearch || pricing !== 'ALL' || Object.keys(specFilter).length > 0)

  const catName = (c) => (isAr ? c?.nameAr : c?.nameEn || c?.nameAr)

  // Active filters as removable chips
  const filterChips = []
  if (categoryId) {
    const c = (apiCategories || []).find((x) => x.id === categoryId)
    filterChips.push({ id: 'cat', label: catName(c) || t('marketplace.allCategories'), remove: () => chooseCategory(undefined) })
  }
  if (debouncedSearch) filterChips.push({ id: 'q', label: `“${debouncedSearch}”`, remove: () => setSearchInput('') })
  if (pricing !== 'ALL') {
    filterChips.push({
      id: 'pricing',
      label: pricing === 'FIXED' ? t('marketplace.fixedPriceFilter') : t('supplierProducts.negotiable'),
      remove: () => updateParams({ pricing: null }),
    })
  }
  Object.entries(specFilter).forEach(([param, val]) => {
    const [, key, part] = param.split('.')
    const f = specFields.find((x) => x.key === key)
    const fieldLabel = f ? (isAr ? f.labelAr || f.labelEn : f.labelEn || f.labelAr) : key
    const opt = f?.options?.find((o) => o.value === val)
    const valueLabel = opt ? (isAr ? opt.labelAr || opt.labelEn : opt.labelEn || opt.labelAr) : val
    const prefix = part === 'min' ? `${t('marketplace.filterFrom')} ` : part === 'max' ? `${t('marketplace.filterTo')} ` : ''
    filterChips.push({ id: param, label: `${fieldLabel}: ${prefix}${valueLabel}`, remove: () => updateParams({ [param]: null }) })
  })
  const mobileFilterCount = (pricing !== 'ALL' ? 1 : 0) + Object.keys(specFilter).length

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
              <>
                <Button as={Link} to="/catalog/my-products" variant="outline" size="md" icon={<Package size={18} />}>
                  {t('marketplace.myListedProducts')}
                </Button>
                <Button as={Link} to="/catalog/my-products?new=1" variant="primary" size="md" icon={<PlusCircle size={18} />}>
                  {t('supplierProducts.newProduct')}
                </Button>
              </>
            )}
            {isBuyer && (
              <Button as={Link} to="/rfqs/create" variant="primary" size="md" icon={<PlusCircle size={18} />}>
                {t('marketplace.createRfq')}
              </Button>
            )}
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Input
                aria-label={t('marketplace.searchProducts')}
                placeholder={t('marketplace.searchByProductName')}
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
            <label className="flex items-center gap-2 text-xs font-bold text-slate-400 shrink-0">
              {t('marketplace.sort.label')}
              <select
                value={sort}
                onChange={(e) => updateParams({ sort: e.target.value === 'newest' ? null : e.target.value })}
                className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-[#06245B] focus:outline-none focus:border-[#1266D6]"
                data-testid="sort-select"
              >
                {SORT_KEYS.map((k) => (
                  <option key={k} value={k}>{t(`marketplace.sort.${k}`)}</option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={() => setFiltersOpen((o) => !o)}
              aria-expanded={filtersOpen}
              className="md:hidden inline-flex items-center justify-center gap-2 h-11 rounded-xl border border-slate-200 text-sm font-bold text-[#06245B]"
            >
              <SlidersHorizontal size={16} />
              {t('marketplace.filters')}
              {mobileFilterCount > 0 && (
                <span className="min-w-5 h-5 px-1 rounded-full bg-[#1266D6] text-white text-[11px] leading-5 text-center">{mobileFilterCount}</span>
              )}
            </button>
          </div>

          <div className={`${filtersOpen ? 'block' : 'hidden'} md:block space-y-3`}>
            <div className="flex items-center gap-2 pt-1 flex-wrap">
              <span className="text-xs text-slate-400 font-bold">{t('marketplace.pricing')}</span>
              <FilterPill active={pricing === 'ALL'} onClick={() => updateParams({ pricing: null })} activeClass="bg-[#06245B] text-white">
                {t('common.all')}
              </FilterPill>
              <FilterPill active={pricing === 'FIXED'} onClick={() => updateParams({ pricing: 'FIXED' })} activeClass="bg-blue-600 text-white">
                {t('marketplace.fixedPriceFilter')}
              </FilterPill>
              <FilterPill active={pricing === 'NEGOTIABLE'} onClick={() => updateParams({ pricing: 'NEGOTIABLE' })} activeClass="bg-amber-600 text-white">
                {t('supplierProducts.negotiable')}
              </FilterPill>
            </div>
            <SpecFilters fields={specFields} value={specFilter} FilterPill={FilterPill} onChange={updateParams} />
          </div>

          {filterChips.length > 0 && (
            <div className="flex items-center gap-2 flex-wrap pt-1" data-testid="active-filters">
              {filterChips.map((c) => (
                <span key={c.id} className="inline-flex items-center gap-1 ps-3 pe-1.5 py-1 rounded-full bg-[#EAF4FF] text-[#06245B] text-xs font-semibold">
                  {c.label}
                  <button
                    type="button"
                    onClick={c.remove}
                    aria-label={t('marketplace.removeFilter', { label: c.label })}
                    className="p-0.5 rounded-full hover:bg-white"
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
              <button type="button" onClick={resetFilters} className="text-xs font-bold text-[#1266D6] hover:underline">
                {t('marketplace.clearAll')}
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Categories: chips on mobile, sidebar on desktop */}
        <nav aria-label={t('marketplace.industrySectors')} className="lg:hidden -mx-1 overflow-x-auto">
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
                        selected ? 'bg-[#EAF4FF] text-[#06245B] font-bold' : 'text-slate-600 hover:bg-[#F4F7FB] hover:text-[#06245B]'
                      }`}
                    >
                      <span className="truncate block">{opt.label}{opt.closed && <ComingSoonBadge className="ms-1.5" />}</span>
                    </button>
                  </li>
                )
              })}
            </ul>

            <HowOrderingWorks className="mt-6" />
          </div>
        </aside>

        {/* Products */}
        <section className="lg:col-span-3" aria-busy={isFetching}>
          {closedSector ? (
            <ClosedSectorPanel sector={{ id: closedSector.id, code: closedSector.code, name: isAr ? closedSector.nameAr : closedSector.nameEn || closedSector.nameAr }} />
          ) : (<>
          <details className="lg:hidden mb-3 group">
            <summary className="cursor-pointer text-xs font-bold text-[#1266D6]">{t('marketplace.how.title')}</summary>
            <HowOrderingWorks className="mt-2" />
          </details>

          {!isLoading && !isError && (
            <p className="text-xs text-slate-500 mb-3" aria-live="polite" data-testid="results-count">
              {t('supplierProducts.countProducts', { count: fmt.number(totalCount) })}
              {isFetching && !isFetchingNextPage && <span className="ms-2 text-slate-400">{t('marketplace.updating')}</span>}
            </p>
          )}

          {isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <ProductCardSkeleton key={i} />
              ))}
            </div>
          ) : isError ? (
            <div className="bg-white rounded-3xl p-12 border border-red-200 text-center space-y-4">
              <AlertCircle size={36} className="mx-auto text-red-500" />
              <p className="text-sm text-slate-600">{t('marketplace.couldNotLoadProducts')}</p>
              <Button variant="outline" size="sm" onClick={() => refetch()}>
                {t('myOffers.retry')}
              </Button>
            </div>
          ) : products.length === 0 ? (
            <div className="bg-white rounded-3xl p-12 border border-slate-200/80 text-center">
              <EmptyState
                icon={Package}
                title={t('marketplace.noProductsFound')}
                description={hasActiveFilters ? t('marketplace.tryAdjustingYourSearch') : t('marketplace.suppliersHaveNotListed')}
                action={
                  hasActiveFilters ? (
                    <Button variant="outline" size="sm" onClick={resetFilters}>
                      {t('marketplace.resetFilters')}
                    </Button>
                  ) : isBuyer ? (
                    <Button as={Link} to="/rfqs/create" variant="primary" size="sm">
                      {t('marketplace.createRfq')}
                    </Button>
                  ) : null
                }
              />
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {products.map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    isAr={isAr}
                    actionState={actionState}
                    ownCompanyId={user?.company?.id}
                    specRows={specRowsOf(product, sectorTemplates, apiCategories, isAr, SPEC_CHIPS_ON_CARD)}
                    onNegotiate={canNegotiate ? handleNegotiate : undefined}
                    onBuy={canBuy ? handleBuy : undefined}
                  />
                ))}
              </div>

              {hasNextPage && (
                <div className="mt-6 text-center">
                  <Button variant="outline" onClick={() => fetchNextPage()} disabled={isFetchingNextPage}>
                    {t('marketplace.showMore')}
                  </Button>
                </div>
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